"""Applies app/migrations/*.sql (idempotent: CREATE ... IF NOT EXISTS) at startup."""
from pathlib import Path

from sqlalchemy import text

from app.core.database import db

MIGRATIONS_DIR = Path(__file__).resolve().parent.parent / "migrations"


async def apply_migrations() -> None:
    async with db.engine.begin() as conn:
        for f in sorted(MIGRATIONS_DIR.glob("*.sql")):
            for stmt in [s.strip().rstrip(";") for s in f.read_text().split(";\n")]:
                body = "\n".join(l for l in stmt.splitlines() if not l.strip().startswith("--")).strip()
                if body:
                    await conn.execute(text(body))
        # scans left "running" by a previous process can never finish
        await conn.execute(text("UPDATE integrations.discovery_scans SET status='failed', error='Interrompida (reinício do servidor)', "
                                "finished_at=NOW() WHERE status IN ('pending','running')"))
