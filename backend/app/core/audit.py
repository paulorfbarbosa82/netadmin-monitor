"""Writes security-relevant events to audit.audit_logs (caller commits)."""
import json
from typing import Optional

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession


async def audit(session: AsyncSession, *, user: Optional[str], action: str, resource_type: str,
                resource_name: Optional[str] = None, success: bool = True, ip: Optional[str] = None,
                error: Optional[str] = None, extra: Optional[dict] = None) -> None:
    await session.execute(
        text("INSERT INTO audit.audit_logs (user_name, user_ip, action, resource_type, resource_name, success, error_message, extra) "
             "VALUES (:u, CAST(:ip AS inet), :a, :rt, :rn, :ok, :err, CAST(:extra AS jsonb))"),
        {"u": user, "ip": ip, "a": action, "rt": resource_type, "rn": resource_name, "ok": success,
         "err": error, "extra": json.dumps(extra or {})},
    )
