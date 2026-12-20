"""
NetAdmin Monitor - Database Connection
Async SQLAlchemy with TimescaleDB support
"""
from contextlib import asynccontextmanager
from typing import AsyncGenerator

from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.pool import NullPool
from sqlalchemy import event, text

from app.core.config import settings


class DatabaseManager:
    def __init__(self):
        self._engine: AsyncEngine | None = None
        self._session_factory: async_sessionmaker[AsyncSession] | None = None

    def init(self) -> None:
        """Initialize database engine and session factory."""
        self._engine = create_async_engine(
            settings.DATABASE_URL,
            pool_size=settings.DATABASE_POOL_SIZE,
            max_overflow=settings.DATABASE_MAX_OVERFLOW,
            pool_timeout=settings.DATABASE_POOL_TIMEOUT,
            pool_recycle=settings.DATABASE_POOL_RECYCLE,
            pool_pre_ping=True,
            echo=settings.APP_DEBUG,
            # For TimescaleDB, we don't need NullPool in production
            # poolclass=NullPool if settings.APP_DEBUG else None,
        )
        self._session_factory = async_sessionmaker(
            self._engine,
            class_=AsyncSession,
            expire_on_commit=False,
            autoflush=False,
        )

        # Register event listeners
        self._register_events()

    def _register_events(self) -> None:
        @event.listens_for(self._engine.sync_engine, "connect")
        def set_timezone(dbapi_connection, connection_record):
            """Set timezone on connection."""
            cursor = dbapi_connection.cursor()
            cursor.execute(f"SET TIME ZONE '{settings.APP_TIMEZONE}'")
            cursor.close()

    async def close(self) -> None:
        """Close database connections."""
        if self._engine:
            await self._engine.dispose()
            self._engine = None
            self._session_factory = None

    @property
    def engine(self) -> AsyncEngine:
        if not self._engine:
            raise RuntimeError("Database not initialized. Call init() first.")
        return self._engine

    @property
    def session_factory(self) -> async_sessionmaker[AsyncSession]:
        if not self._session_factory:
            raise RuntimeError("Database not initialized. Call init() first.")
        return self._session_factory

    @asynccontextmanager
    async def session(self) -> AsyncGenerator[AsyncSession, None]:
        """Get a database session."""
        async with self.session_factory() as session:
            try:
                yield session
                await session.commit()
            except Exception:
                await session.rollback()
                raise
            finally:
                await session.close()

    async def health_check(self) -> bool:
        """Check database connectivity."""
        try:
            async with self.session() as session:
                await session.execute(text("SELECT 1"))
            return True
        except Exception:
            return False

    async def create_extension(self, extension: str) -> None:
        """Create PostgreSQL extension (for migrations)."""
        async with self.session() as session:
            await session.execute(text(f'CREATE EXTENSION IF NOT EXISTS "{extension}"'))

    async def create_hypertable(
        self,
        table: str,
        time_column: str,
        chunk_interval: str = "1 day",
        if_not_exists: bool = True,
    ) -> None:
        """Create TimescaleDB hypertable."""
        async with self.session() as session:
            sql = f"""
                SELECT create_hypertable(
                    '{table}',
                    '{time_column}',
                    chunk_time_interval => INTERVAL '{chunk_interval}',
                    if_not_exists => {str(if_not_exists).lower()},
                    migrate_data => TRUE
                )
            """
            await session.execute(text(sql))


# Global instance
db = DatabaseManager()

# Dependency for FastAPI
get_db_session = db.session