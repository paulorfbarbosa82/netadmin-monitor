"""
NetAdmin Monitor - Users and permission groups (admin API; guarded by users:read / users:write)
"""
from datetime import datetime, timezone
from typing import List, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import audit
from app.core.authz import client_ip, current_user, lock_remaining_minutes, validate_password_policy
from app.core.database import get_db_session
from app.core.permissions import ALL_PERMISSIONS, RESOURCES, is_valid_permission
from app.core.security import hash_password
from app.models.users import Group, User

router = APIRouter()


# ------------------------------------------------------------------ helpers
def _effective(perms: set) -> set:
    return perms | {p.replace(":write", ":read") for p in perms if p.endswith(":write")}


def _assert_can_grant(caller: User, perms: set) -> None:
    """Only administrators may grant '*'; everyone else may only grant permissions they hold themselves."""
    if caller.is_admin:
        return
    if "*" in perms or not perms <= _effective(caller.permissions):
        raise HTTPException(403, "Você não pode conceder permissões que não possui")


def _assert_can_manage(caller: User, target: User) -> None:
    if target.is_admin and not caller.is_admin:
        raise HTTPException(403, "Somente administradores podem alterar um administrador")


async def _active_admins(session: AsyncSession, excluding: Optional[UUID] = None) -> int:
    users = (await session.execute(select(User).where(User.is_active.is_(True)))).scalars().all()
    return sum(1 for u in users if u.is_admin and u.id != excluding)


async def _groups_by_ids(session: AsyncSession, ids: List[UUID]) -> List[Group]:
    if not ids:
        return []
    groups = (await session.execute(select(Group).where(Group.id.in_(ids)))).scalars().all()
    if len(groups) != len(set(ids)):
        raise HTTPException(422, "Grupo não encontrado")
    return list(groups)


def _user_out(u: User) -> dict:
    return {
        "id": u.id, "username": u.username, "full_name": u.full_name, "email": u.email, "is_active": u.is_active,
        "mfa_enabled": u.mfa_enabled, "must_change_password": u.must_change_password, "is_admin": u.is_admin,
        "locked": lock_remaining_minutes(u) > 0, "last_login": u.last_login, "created_at": u.created_at,
        "groups": [{"id": g.id, "name": g.name} for g in u.groups],
    }


def _group_out(g: Group) -> dict:
    return {"id": g.id, "name": g.name, "description": g.description, "permissions": list(g.permissions or []),
            "require_mfa": g.require_mfa, "is_system": g.is_system, "member_count": len(g.users)}


# ------------------------------------------------------------------ catalog
@router.get("/permissions")
async def permission_catalog():
    return {"resources": [{"key": k, "label": v} for k, v in RESOURCES.items()], "permissions": ALL_PERMISSIONS}


# ------------------------------------------------------------------ users
class UserCreate(BaseModel):
    username: str = Field(min_length=3, max_length=64, pattern=r"^[A-Za-z0-9._@-]+$")
    full_name: Optional[str] = Field(None, max_length=150)
    email: Optional[str] = Field(None, max_length=200)
    password: str = Field(min_length=1, max_length=256)
    group_ids: List[UUID] = []
    is_active: bool = True
    must_change_password: bool = True

    @field_validator("username", "full_name", "email", mode="before")
    @classmethod
    def _strip(cls, v):
        return v.strip() if isinstance(v, str) else v


class UserUpdate(BaseModel):
    full_name: Optional[str] = Field(None, max_length=150)
    email: Optional[str] = Field(None, max_length=200)
    is_active: Optional[bool] = None
    group_ids: Optional[List[UUID]] = None


class PasswordReset(BaseModel):
    password: str = Field(min_length=1, max_length=256)
    must_change_password: bool = True


@router.get("/users")
async def list_users(session: AsyncSession = Depends(get_db_session)):
    users = (await session.execute(select(User).order_by(func.lower(User.username)))).scalars().all()
    return [_user_out(u) for u in users]


@router.post("/users", status_code=status.HTTP_201_CREATED)
async def create_user(body: UserCreate, request: Request, caller: User = Depends(current_user),
                      session: AsyncSession = Depends(get_db_session)):
    if (await session.execute(select(User.id).where(func.lower(User.username) == body.username.lower()))).first():
        raise HTTPException(409, f"Já existe um usuário '{body.username}'")
    validate_password_policy(body.password, body.username)
    groups = await _groups_by_ids(session, body.group_ids)
    for g in groups:
        _assert_can_grant(caller, set(g.permissions or []))
    user = User(username=body.username, full_name=body.full_name, email=body.email, is_active=body.is_active,
                password_hash=hash_password(body.password), password_changed_at=datetime.now(timezone.utc),
                must_change_password=body.must_change_password, groups=groups)
    session.add(user)
    await session.flush()
    await audit(session, user=caller.username, action="create", resource_type="user", resource_name=user.username,
                ip=client_ip(request), extra={"groups": [g.name for g in groups]})
    await session.commit()
    await session.refresh(user)
    return _user_out(user)


@router.patch("/users/{user_id}")
async def update_user(user_id: UUID, body: UserUpdate, request: Request, caller: User = Depends(current_user),
                      session: AsyncSession = Depends(get_db_session)):
    user = await session.get(User, user_id)
    if not user:
        raise HTTPException(404, "Usuário não encontrado")
    _assert_can_manage(caller, user)
    data = body.model_dump(exclude_unset=True)
    new_groups = None
    if "group_ids" in data and data["group_ids"] is not None:
        new_groups = await _groups_by_ids(session, data["group_ids"])
        for g in new_groups:
            _assert_can_grant(caller, set(g.permissions or []))
    will_be_admin = user.is_admin if new_groups is None else any("*" in (g.permissions or []) for g in new_groups)
    will_be_active = data.get("is_active", user.is_active)
    if user.id == caller.id and (will_be_active is False):
        raise HTTPException(409, "Você não pode desativar a si mesmo")
    if user.is_admin and user.is_active and (not will_be_admin or not will_be_active):
        if await _active_admins(session, excluding=user.id) == 0:
            raise HTTPException(409, "Não é possível remover o último administrador ativo")
    for k in ("full_name", "email", "is_active"):
        if k in data:
            setattr(user, k, data[k].strip() if isinstance(data[k], str) else data[k])
    if new_groups is not None:
        user.groups = new_groups
    await audit(session, user=caller.username, action="update", resource_type="user", resource_name=user.username,
                ip=client_ip(request), extra={k: (v if k != "group_ids" else [str(i) for i in v or []]) for k, v in data.items()})
    await session.commit()
    await session.refresh(user)
    return _user_out(user)


@router.post("/users/{user_id}/password")
async def reset_user_password(user_id: UUID, body: PasswordReset, request: Request, caller: User = Depends(current_user),
                              session: AsyncSession = Depends(get_db_session)):
    user = await session.get(User, user_id)
    if not user:
        raise HTTPException(404, "Usuário não encontrado")
    _assert_can_manage(caller, user)
    validate_password_policy(body.password, user.username)
    user.password_hash = hash_password(body.password)
    user.password_changed_at = datetime.now(timezone.utc)   # invalidates the user's existing sessions
    user.must_change_password = body.must_change_password
    user.failed_attempts, user.locked_until = 0, None
    await audit(session, user=caller.username, action="update", resource_type="password", resource_name=user.username, ip=client_ip(request))
    await session.commit()
    return {"ok": True}


@router.post("/users/{user_id}/unlock")
async def unlock_user(user_id: UUID, request: Request, caller: User = Depends(current_user), session: AsyncSession = Depends(get_db_session)):
    user = await session.get(User, user_id)
    if not user:
        raise HTTPException(404, "Usuário não encontrado")
    _assert_can_manage(caller, user)
    user.failed_attempts, user.locked_until = 0, None
    await audit(session, user=caller.username, action="update", resource_type="user", resource_name=user.username,
                ip=client_ip(request), extra={"unlock": True})
    await session.commit()
    return {"ok": True}


@router.post("/users/{user_id}/mfa/reset")
async def reset_user_mfa(user_id: UUID, request: Request, caller: User = Depends(current_user), session: AsyncSession = Depends(get_db_session)):
    user = await session.get(User, user_id)
    if not user:
        raise HTTPException(404, "Usuário não encontrado")
    _assert_can_manage(caller, user)
    user.mfa_enabled, user.mfa_secret_enc, user.recovery_codes, user.mfa_last_step = False, None, [], 0
    user.password_changed_at = datetime.now(timezone.utc)   # drop sessions opened with the old factor
    await audit(session, user=caller.username, action="update", resource_type="mfa", resource_name=user.username,
                ip=client_ip(request), extra={"mfa": "reset by admin"})
    await session.commit()
    return {"ok": True}


@router.delete("/users/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_user(user_id: UUID, request: Request, caller: User = Depends(current_user), session: AsyncSession = Depends(get_db_session)):
    user = await session.get(User, user_id)
    if not user:
        raise HTTPException(404, "Usuário não encontrado")
    if user.id == caller.id:
        raise HTTPException(409, "Você não pode excluir a si mesmo")
    _assert_can_manage(caller, user)
    if user.is_admin and user.is_active and await _active_admins(session, excluding=user.id) == 0:
        raise HTTPException(409, "Não é possível excluir o último administrador ativo")
    await audit(session, user=caller.username, action="delete", resource_type="user", resource_name=user.username, ip=client_ip(request))
    await session.delete(user)
    await session.commit()


# ------------------------------------------------------------------ groups
class GroupIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    description: Optional[str] = None
    permissions: List[str] = []
    require_mfa: bool = False

    @field_validator("name", mode="before")
    @classmethod
    def _strip(cls, v):
        return v.strip() if isinstance(v, str) else v

    @field_validator("permissions")
    @classmethod
    def _valid(cls, v):
        bad = [p for p in v if not is_valid_permission(p)]
        if bad:
            raise ValueError(f"Permissão inválida: {bad[0]}")
        return sorted(set(v))


class GroupUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=100)
    description: Optional[str] = None
    permissions: Optional[List[str]] = None
    require_mfa: Optional[bool] = None

    @field_validator("permissions")
    @classmethod
    def _valid(cls, v):
        if v is None:
            return v
        bad = [p for p in v if not is_valid_permission(p)]
        if bad:
            raise ValueError(f"Permissão inválida: {bad[0]}")
        return sorted(set(v))


@router.get("/groups")
async def list_groups(session: AsyncSession = Depends(get_db_session)):
    groups = (await session.execute(select(Group).order_by(Group.is_system.desc(), Group.name))).scalars().all()
    return [_group_out(g) for g in groups]


@router.post("/groups", status_code=status.HTTP_201_CREATED)
async def create_group(body: GroupIn, request: Request, caller: User = Depends(current_user), session: AsyncSession = Depends(get_db_session)):
    if (await session.execute(select(Group.id).where(func.lower(Group.name) == body.name.lower()))).first():
        raise HTTPException(409, f"Já existe um grupo '{body.name}'")
    _assert_can_grant(caller, set(body.permissions))
    group = Group(name=body.name, description=body.description, permissions=body.permissions, require_mfa=body.require_mfa)
    session.add(group)
    await session.flush()
    await audit(session, user=caller.username, action="create", resource_type="group", resource_name=group.name,
                ip=client_ip(request), extra={"permissions": body.permissions})
    await session.commit()
    await session.refresh(group)
    return _group_out(group)


@router.patch("/groups/{group_id}")
async def update_group(group_id: UUID, body: GroupUpdate, request: Request, caller: User = Depends(current_user),
                       session: AsyncSession = Depends(get_db_session)):
    group = await session.get(Group, group_id)
    if not group:
        raise HTTPException(404, "Grupo não encontrado")
    data = body.model_dump(exclude_unset=True)
    if group.is_system and ("name" in data or "permissions" in data):
        raise HTTPException(409, "O nome e as permissões do grupo padrão de administradores não podem ser alterados")
    if "*" in (group.permissions or []) and not caller.is_admin:
        raise HTTPException(403, "Somente administradores podem alterar este grupo")
    if "permissions" in data:
        _assert_can_grant(caller, set(data["permissions"]))
    if "name" in data:
        data["name"] = data["name"].strip()
        if (await session.execute(select(Group.id).where(func.lower(Group.name) == data["name"].lower(), Group.id != group_id))).first():
            raise HTTPException(409, f"Já existe um grupo '{data['name']}'")
    # removing '*' from a group must not strand the system without administrators
    if "permissions" in data and "*" in (group.permissions or []) and "*" not in data["permissions"]:
        if await _active_admins(session) - sum(1 for u in group.users if u.is_active and u.is_admin) <= 0:
            raise HTTPException(409, "Isso removeria o último administrador ativo")
    for k, v in data.items():
        setattr(group, k, v)
    await audit(session, user=caller.username, action="update", resource_type="group", resource_name=group.name, ip=client_ip(request), extra=data)
    await session.commit()
    await session.refresh(group)
    return _group_out(group)


@router.delete("/groups/{group_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_group(group_id: UUID, request: Request, caller: User = Depends(current_user), session: AsyncSession = Depends(get_db_session)):
    group = await session.get(Group, group_id)
    if not group:
        raise HTTPException(404, "Grupo não encontrado")
    if group.is_system:
        raise HTTPException(409, "O grupo padrão de administradores não pode ser excluído")
    if group.users:
        raise HTTPException(409, f"O grupo tem {len(group.users)} usuário(s). Remova-os do grupo antes de excluir.")
    await audit(session, user=caller.username, action="delete", resource_type="group", resource_name=group.name, ip=client_ip(request))
    await session.delete(group)
    await session.commit()
