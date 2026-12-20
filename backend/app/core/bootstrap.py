"""First start: create the initial administrator from ADMIN_USERNAME / ADMIN_PASSWORD (only if there are no users)."""
import logging

from sqlalchemy import func, select

from app.core.config import settings
from app.core.database import db
from app.core.security import hash_password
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
        logger.warning("initial_admin_created username=%s (ADMIN_PASSWORD is only used for this first start)", settings.ADMIN_USERNAME)
