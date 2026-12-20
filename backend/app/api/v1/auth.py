"""
NetAdmin Monitor - Auth API: login with optional TOTP MFA, enrollment, self-service account
"""
import hashlib
import hmac
import secrets
import time
from datetime import datetime, timezone
from typing import List, Optional

import pyotp
import segno
from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import audit
from app.core.authz import (
    bearer, client_ip, current_user_any, dummy_hash, issue_token, load_user_from_token, lock_remaining_minutes,
    register_failure, register_success, validate_password_policy,
)
from app.core.config import settings
from app.core.crypto import decrypt_secret, encrypt_secret
from app.core.database import get_db_session
from app.core.security import hash_password, verify_password
from app.models.users import User

router = APIRouter()
ISSUER = "NetAdmin Monitor"
TOTP_STEP = 30
GENERIC_LOGIN_ERROR = "Usuário ou senha inválidos"


def user_payload(u: User) -> dict:
    perms = u.permissions
    return {
        "id": str(u.id), "username": u.username, "full_name": u.full_name, "email": u.email or "",
        "mfa_enabled": u.mfa_enabled, "mfa_required": u.mfa_required_by_group and not u.mfa_enabled,
        "must_change_password": u.must_change_password, "is_admin": "*" in perms,
        "permissions": sorted(perms), "groups": [g.name for g in u.groups], "roles": [g.name for g in u.groups],
    }


# ------------------------------------------------------------------ TOTP / recovery helpers
def _normalize_code(code: str) -> str:
    return code.replace(" ", "").replace("-", "").strip().lower()


def verify_totp(user: User, code: str) -> bool:
    """Accepts the previous/current/next 30s window; a given window can be used once (replay protection)."""
    if not user.mfa_secret_enc or not code.isdigit() or len(code) != 6:
        return False
    totp = pyotp.TOTP(decrypt_secret(user.mfa_secret_enc), interval=TOTP_STEP)
    now_step = int(time.time()) // TOTP_STEP
    for step in (now_step - 1, now_step, now_step + 1):
        if hmac.compare_digest(totp.generate_otp(step), code) and step > (user.mfa_last_step or 0):
            user.mfa_last_step = step
            return True
    return False


def _hash_recovery(code: str) -> str:
    return hashlib.sha256(_normalize_code(code).encode()).hexdigest()


def new_recovery_codes(n: int = 8) -> List[str]:
    return [f"{secrets.token_hex(2)}-{secrets.token_hex(2)}" for _ in range(n)]


def use_recovery_code(user: User, code: str) -> bool:
    h = _hash_recovery(code)
    for stored in list(user.recovery_codes or []):
        if hmac.compare_digest(stored, h):
            user.recovery_codes = [c for c in user.recovery_codes if c != stored]
            return True
    return False


def verify_second_factor(user: User, raw: str) -> bool:
    code = _normalize_code(raw)
    if code.isdigit() and len(code) == 6:
        return verify_totp(user, code)
    return use_recovery_code(user, raw)


def _complete_login(user: User) -> dict:
    register_success(user)
    return {"status": "ok", "access_token": issue_token(user), "token_type": "bearer", "user": user_payload(user)}


# ------------------------------------------------------------------ login
class LoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=256)


class MfaVerifyRequest(BaseModel):
    temp_token: str
    code: str = Field(min_length=6, max_length=20)


@router.post("/login")
async def login(body: LoginRequest, request: Request, session: AsyncSession = Depends(get_db_session)):
    ip = client_ip(request)
    uname = body.username.strip()
    user = (await session.execute(select(User).where(func.lower(User.username) == uname.lower()))).scalar_one_or_none()

    if user is None:
        verify_password(body.password, dummy_hash())  # constant-ish time
        await audit(session, user=uname, action="login", resource_type="auth", success=False, ip=ip, error="unknown user")
        await session.commit()
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, GENERIC_LOGIN_ERROR)

    mins = lock_remaining_minutes(user)
    if mins:
        await audit(session, user=user.username, action="login", resource_type="auth", success=False, ip=ip, error="locked")
        await session.commit()
        raise HTTPException(status.HTTP_423_LOCKED, f"Conta bloqueada por tentativas inválidas. Tente novamente em {mins} min.")

    password_ok = verify_password(body.password, user.password_hash)
    if not password_ok or not user.is_active:
        if not password_ok:
            register_failure(user)
        await audit(session, user=user.username, action="login", resource_type="auth", success=False, ip=ip,
                    error="bad password" if not password_ok else "inactive")
        await session.commit()
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, GENERIC_LOGIN_ERROR)

    if user.mfa_enabled:
        await session.commit()
        return {"status": "mfa_required", "temp_token": issue_token(user, "mfa", minutes=5)}
    if user.mfa_required_by_group:
        await session.commit()
        return {"status": "mfa_setup_required", "temp_token": issue_token(user, "mfa_setup", minutes=10)}

    result = _complete_login(user)
    await audit(session, user=user.username, action="login", resource_type="auth", ip=ip)
    await session.commit()
    return result


@router.post("/mfa/verify")
async def mfa_verify(body: MfaVerifyRequest, request: Request, session: AsyncSession = Depends(get_db_session)):
    ip = client_ip(request)
    user = await load_user_from_token(body.temp_token, session, ("mfa",))
    mins = lock_remaining_minutes(user)
    if mins:
        raise HTTPException(status.HTTP_423_LOCKED, f"Conta bloqueada por tentativas inválidas. Tente novamente em {mins} min.")
    if not verify_second_factor(user, body.code):
        register_failure(user)
        await audit(session, user=user.username, action="login", resource_type="auth", success=False, ip=ip, error="bad mfa code")
        await session.commit()
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Código inválido ou já utilizado")
    result = _complete_login(user)
    await audit(session, user=user.username, action="login", resource_type="auth", ip=ip, extra={"mfa": True})
    await session.commit()
    return result


# ------------------------------------------------------------------ MFA enrollment (access token OR mfa_setup token)
async def _user_for_enrollment(creds=Depends(bearer), session: AsyncSession = Depends(get_db_session)) -> User:
    return await load_user_from_token(creds.credentials if creds else None, session, ("access", "mfa_setup"))


class EnableRequest(BaseModel):
    code: str = Field(min_length=6, max_length=8)


@router.post("/mfa/setup")
async def mfa_setup(user: User = Depends(_user_for_enrollment), session: AsyncSession = Depends(get_db_session)):
    if user.mfa_enabled:
        raise HTTPException(409, "MFA já está ativado. Desative antes de configurar novamente.")
    secret = pyotp.random_base32()
    user.mfa_secret_enc = encrypt_secret(secret)
    uri = pyotp.TOTP(secret, interval=TOTP_STEP).provisioning_uri(name=user.username, issuer_name=ISSUER)
    await session.commit()
    return {"secret": secret, "otpauth_uri": uri, "qr_svg": segno.make(uri, error="m").svg_data_uri(scale=5, border=2)}


@router.post("/mfa/enable")
async def mfa_enable(body: EnableRequest, request: Request, user: User = Depends(_user_for_enrollment),
                     session: AsyncSession = Depends(get_db_session)):
    if user.mfa_enabled:
        raise HTTPException(409, "MFA já está ativado")
    if not user.mfa_secret_enc:
        raise HTTPException(409, "Inicie a configuração antes (gere o QR code)")
    if not verify_totp(user, _normalize_code(body.code)):
        register_failure(user)
        await session.commit()
        raise HTTPException(400, "Código inválido. Confira a hora do celular e tente de novo.")
    codes = new_recovery_codes()
    user.mfa_enabled = True
    user.recovery_codes = [_hash_recovery(c) for c in codes]
    register_success(user)
    await audit(session, user=user.username, action="update", resource_type="mfa", resource_name=user.username,
                ip=client_ip(request), extra={"mfa": "enabled"})
    await session.commit()
    return {"recovery_codes": codes, "access_token": issue_token(user), "token_type": "bearer", "user": user_payload(user)}


class DisableRequest(BaseModel):
    password: str
    code: str


@router.post("/mfa/disable")
async def mfa_disable(body: DisableRequest, request: Request, user: User = Depends(current_user_any),
                      session: AsyncSession = Depends(get_db_session)):
    if user.mfa_required_by_group:
        raise HTTPException(403, "Um dos seus grupos exige MFA; não é possível desativar.")
    if not user.mfa_enabled:
        raise HTTPException(409, "MFA não está ativado")
    if not verify_password(body.password, user.password_hash) or not verify_second_factor(user, body.code):
        register_failure(user)
        await session.commit()
        raise HTTPException(400, "Senha ou código inválido")
    user.mfa_enabled, user.mfa_secret_enc, user.recovery_codes, user.mfa_last_step = False, None, [], 0
    await audit(session, user=user.username, action="update", resource_type="mfa", resource_name=user.username,
                ip=client_ip(request), extra={"mfa": "disabled"})
    await session.commit()
    return {"user": user_payload(user)}


# ------------------------------------------------------------------ self-service
@router.get("/me")
async def me(user: User = Depends(current_user_any)):
    return user_payload(user)


class PasswordChange(BaseModel):
    current_password: str
    new_password: str = Field(min_length=1, max_length=256)


@router.post("/me/password")
async def change_my_password(body: PasswordChange, request: Request, user: User = Depends(current_user_any),
                             session: AsyncSession = Depends(get_db_session)):
    if not verify_password(body.current_password, user.password_hash):
        register_failure(user)
        await session.commit()
        raise HTTPException(400, "Senha atual incorreta")
    validate_password_policy(body.new_password, user.username)
    if verify_password(body.new_password, user.password_hash):
        raise HTTPException(422, "A nova senha deve ser diferente da atual")
    user.password_hash = hash_password(body.new_password)
    user.password_changed_at = datetime.now(timezone.utc)
    user.must_change_password = False
    await audit(session, user=user.username, action="update", resource_type="password", resource_name=user.username, ip=client_ip(request))
    await session.commit()
    return {"access_token": issue_token(user), "token_type": "bearer", "user": user_payload(user)}
