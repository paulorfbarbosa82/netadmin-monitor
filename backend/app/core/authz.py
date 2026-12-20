"""
Authentication/authorization dependencies.

Token types (JWT "type" claim):  access | mfa (password OK, waiting for 2nd factor) | mfa_setup (must enroll MFA).
Users and permissions are re-read from the database on every request, so disabling a user or editing a group
takes effect immediately; tokens issued before the last password change are rejected.
"""
import ipaddress
import secrets
import time
from datetime import datetime, timedelta, timezone
from typing import Iterable, Optional

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import jwt
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import get_db_session
from app.core.permissions import has_permission
from app.core.security import decode_token, hash_password
from app.models.users import User

bearer = HTTPBearer(auto_error=False)

MAX_FAILED_ATTEMPTS = 5
LOCK_MINUTES = 15
MIN_PASSWORD_LENGTH = 10

_dummy_hash: Optional[str] = None


def dummy_hash() -> str:
    """Used to spend the same time when the username does not exist (no user enumeration by timing)."""
    global _dummy_hash
    if _dummy_hash is None:
        _dummy_hash = hash_password(secrets.token_urlsafe(16))
    return _dummy_hash


def issue_token(user: User, token_type: str = "access", minutes: Optional[int] = None) -> str:
    now = datetime.now(timezone.utc)
    ttl = timedelta(minutes=minutes if minutes else settings.JWT_EXPIRE_MINUTES)
    payload = {"sub": str(user.id), "type": token_type, "iat": int(now.timestamp()), "exp": now + ttl}
    return jwt.encode(payload, settings.APP_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def validate_password_policy(password: str, username: str = "") -> None:
    if len(password) < MIN_PASSWORD_LENGTH:
        raise HTTPException(422, f"A senha deve ter ao menos {MIN_PASSWORD_LENGTH} caracteres")
    if len(password.encode()) > 72:
        raise HTTPException(422, "A senha deve ter no máximo 72 bytes")
    if password.isdigit() or password.isalpha():
        raise HTTPException(422, "A senha deve misturar letras e números (ou símbolos)")
    if username and username.lower() in password.lower():
        raise HTTPException(422, "A senha não pode conter o nome de usuário")


def client_ip(request: Request) -> Optional[str]:
    """Client address if it is a valid IP (audit column is INET); otherwise None - auditing must never break a request."""
    host = request.client.host if request.client else None
    try:
        return str(ipaddress.ip_address(host)) if host else None
    except ValueError:
        return None


async def load_user_from_token(token: Optional[str], session: AsyncSession, types: Iterable[str]) -> User:
    unauthorized = HTTPException(status.HTTP_401_UNAUTHORIZED, "Não autenticado", headers={"WWW-Authenticate": "Bearer"})
    payload = decode_token(token) if token else None
    if not payload or payload.get("type") not in set(types):
        raise unauthorized
    try:
        from uuid import UUID
        user = (await session.execute(select(User).where(User.id == UUID(payload["sub"])))).scalar_one_or_none()
    except (KeyError, ValueError):
        raise unauthorized
    if not user or not user.is_active:
        raise unauthorized
    if user.password_changed_at and int(payload.get("iat", 0)) < int(user.password_changed_at.timestamp()):
        raise unauthorized  # issued before the last password change
    return user


async def current_user_any(creds: Optional[HTTPAuthorizationCredentials] = Depends(bearer),
                           session: AsyncSession = Depends(get_db_session)) -> User:
    """Valid access token; allowed even when the user must change the password (used by /auth/me*)."""
    return await load_user_from_token(creds.credentials if creds else None, session, ("access",))


async def current_user(user: User = Depends(current_user_any)) -> User:
    if user.must_change_password:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "password_change_required")
    return user


def require_perm(resource: str):
    """Router-level dependency: GET/HEAD/OPTIONS need <resource>:read, everything else <resource>:write."""
    async def dep(request: Request, user: User = Depends(current_user)) -> User:
        write = request.method not in ("GET", "HEAD", "OPTIONS")
        if not has_permission(user.permissions, resource, write):
            raise HTTPException(status.HTTP_403_FORBIDDEN, f"Sem permissão ({resource}:{'write' if write else 'read'})")
        return user
    return dep


def lock_remaining_minutes(user: User) -> int:
    if user.locked_until and user.locked_until > datetime.now(timezone.utc):
        return max(1, int((user.locked_until - datetime.now(timezone.utc)).total_seconds() // 60) + 1)
    return 0


def register_failure(user: User) -> None:
    user.failed_attempts = (user.failed_attempts or 0) + 1
    if user.failed_attempts >= MAX_FAILED_ATTEMPTS:
        user.locked_until = datetime.now(timezone.utc) + timedelta(minutes=LOCK_MINUTES)
        user.failed_attempts = 0


def register_success(user: User) -> None:
    user.failed_attempts = 0
    user.locked_until = None
    user.last_login = datetime.now(timezone.utc)
