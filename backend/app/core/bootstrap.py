"""Startup bootstrap: initial admin and default data (idempotent)."""
import logging

from sqlalchemy import func, select

from app.core.config import settings
from app.core.crypto import encrypt_secret
from app.core.database import db
from app.core.security import hash_password
from app.models.snmp import SnmpProfile
from app.models.users import Group, User

logger = logging.getLogger(__name__)


async def ensure_admin() -> None:
    async with db.session_factory() as session:
        if (await session.execute(select(func.count()).select_from(User))).scalar_one() > 0:
            return
        if not settings.ADMIN_PASSWORD:
            logger.warning("no_users_and_no_ADMIN_PASSWORD: login is disabled until ADMIN_PASSWORD is set")
            return
        group = (await session.execute(select(Group).where(Group.name == "Administradores"))).scalar_one_or_none()
        user = User(username=settings.ADMIN_USERNAME, full_name="Administrador", password_hash=hash_password(settings.ADMIN_PASSWORD),
                    groups=[group] if group else [])
        session.add(user)
        await session.commit()
        logger.warning("initial_admin_created username=%s (ADMIN_PASSWORD is only used for this first start)", settings.ADMIN_PASSWORD)


async def ensure_snmp_defaults() -> None:
    """Ensure the default 'public' SNMP community exists."""
    async with db.session_factory() as session:
        exists = (await session.execute(select(SnmpProfile.id).where(func.lower(SnmpProfile.name) == "public"))).first()
        if exists:
            return
        session.add(
            SnmpProfile(
                name="public",
                version="v2c",
                community_enc=encrypt_secret("public"),
                port=161,
                timeout_seconds=2.0,
                retries=1,
                description="Community padrão (somente leitura)",
            )
        )
        await session.commit()
        logger.info("default_snmp_profile_created name=public")
