"""
NetAdmin Monitor - Application Settings
Centralized configuration via Pydantic Settings
"""
from functools import lru_cache
from typing import Annotated, List, Optional
from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore",
    )

    # ============================================================
    # APPLICATION
    # ============================================================
    APP_HOST: str = "0.0.0.0"
    APP_PORT: int = 8001
    APP_DEBUG: bool = True
    APP_SECRET_KEY: str = Field(..., min_length=32)
    APP_CORS_ORIGINS: Annotated[List[str], NoDecode] = [
        "http://localhost:3000",
        "http://localhost:8080",
        "http://localhost:8000",
    ]
    APP_TIMEZONE: str = "America/Sao_Paulo"

    # ============================================================
    # DATABASE (PostgreSQL + TimescaleDB)
    # ============================================================
    DATABASE_URL: str = Field(
        default="postgresql+asyncpg://netadmin:netadmin_dev@localhost:5432/netadmin"
    )
    DATABASE_POOL_SIZE: int = 20
    DATABASE_MAX_OVERFLOW: int = 10
    DATABASE_POOL_TIMEOUT: int = 30
    DATABASE_POOL_RECYCLE: int = 3600

    # ============================================================
    # REDIS
    # ============================================================
    REDIS_URL: str = "redis://localhost:6379/0"
    REDIS_MAX_CONNECTIONS: int = 50
    REDIS_SOCKET_TIMEOUT: int = 5
    REDIS_SOCKET_CONNECT_TIMEOUT: int = 5

    # ============================================================
    # ZABBIX
    # ============================================================
    ZABBIX_URL: str = "http://localhost:8080/api_jsonrpc.php"
    ZABBIX_TOKEN: Optional[str] = None
    ZABBIX_USER: str = "Admin"
    ZABBIX_PASS: str = "zabbix"
    ZABBIX_TIMEOUT: int = 30
    ZABBIX_BATCH_SIZE: int = 50  # Per skill zabbix-ops rate limits
    ZABBIX_THROTTLE_MS: int = 200

    # ============================================================
    # NETBOX
    # ============================================================
    NETBOX_URL: str = "http://localhost:8000"
    NETBOX_TOKEN: Optional[str] = None
    NETBOX_TIMEOUT: int = 30
    NETBOX_THREADING: bool = True

    # ============================================================
    # MIKROTIK (defaults, override per device)
    # ============================================================
    MIKROTIK_API_PORT: int = 443
    MIKROTIK_SSH_PORT: int = 22
    MIKROTIK_API_TIMEOUT: int = 15
    MIKROTIK_SSH_TIMEOUT: int = 30
    MIKROTIK_USE_SSL: bool = True
    MIKROTIK_VERIFY_SSL: bool = False

    # ============================================================
    # BEESWEB
    # ============================================================
    BEESWEB_BASE_URL: str = "https://app.beesweb.com.br"
    BEESWEB_API_URL: Optional[str] = None
    BEESWEB_TOKEN: Optional[str] = None
    BEESWEB_READ_ONLY: bool = True
    BEESWEB_TIMEOUT: int = 30

    # ============================================================
    # CELERY
    # ============================================================
    CELERY_BROKER_URL: Optional[str] = None  # Defaults to REDIS_URL
    CELERY_RESULT_BACKEND: Optional[str] = None  # Defaults to REDIS_URL
    CELERY_TASK_TRACK_STARTED: bool = True
    CELERY_TASK_TIME_LIMIT: int = 3600
    CELERY_WORKER_PREFETCH_MULTIPLIER: int = 4
    CELERY_WORKER_MAX_TASKS_PER_CHILD: int = 100

    # ============================================================
    # LOGGING
    # ============================================================
    LOG_LEVEL: str = "INFO"
    LOG_FORMAT: str = "json"  # json, console
    LOG_FILE: Optional[str] = None

    # ============================================================
    # EVOLUTION API (WhatsApp)
    # ============================================================
    EVOLUTION_URL: Optional[str] = None
    EVOLUTION_APIKEY: Optional[str] = None
    EVOLUTION_INSTANCE: Optional[str] = None

    # ============================================================
    # TELEGRAM
    # ============================================================
    TELEGRAM_BOT_TOKEN: Optional[str] = None
    TELEGRAM_CHAT_ID: Optional[str] = None

    # ============================================================
    # SECURITY
    # ============================================================
    JWT_ALGORITHM: str = "HS256"
    JWT_EXPIRE_MINUTES: int = 60 * 12  # 12 hours
    REFRESH_TOKEN_EXPIRE_DAYS: int = 30
    BCRYPT_ROUNDS: int = 12

    ADMIN_USERNAME: str = "admin"
    ADMIN_PASSWORD: Optional[str] = None  # login is disabled until set via env

    # ============================================================
    # FEATURE FLAGS
    # ============================================================
    FEATURE_TOPOLOGY_MAP: bool = True
    FEATURE_CONFIG_PUSH: bool = True
    FEATURE_GOLDEN_CONFIG: bool = True
    FEATURE_BEESWEB_SYNC: bool = True
    FEATURE_OLT_MANAGEMENT: bool = True
    FEATURE_MIKROTIK_API: bool = True
    FEATURE_REAL_TIME_METRICS: bool = True
    FEATURE_AI_ASSISTANT: bool = False

    @field_validator("APP_CORS_ORIGINS", mode="before")
    @classmethod
    def parse_cors_origins(cls, v):
        if isinstance(v, str):
            return [origin.strip() for origin in v.split(",")]
        return v

    @field_validator("DATABASE_URL")
    @classmethod
    def validate_database_url(cls, v):
        if not v.startswith(("postgresql://", "postgresql+asyncpg://")):
            raise ValueError("DATABASE_URL must be a PostgreSQL connection string")
        return v

    @property
    def celery_broker_url(self) -> str:
        return self.CELERY_BROKER_URL or self.REDIS_URL

    @property
    def celery_result_backend(self) -> str:
        return self.CELERY_RESULT_BACKEND or self.REDIS_URL


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()