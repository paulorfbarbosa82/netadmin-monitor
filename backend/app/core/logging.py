"""
NetAdmin Monitor - Logging Configuration
Structured logging with structlog
"""
import logging
import sys
from typing import Any

import structlog
from structlog.types import EventDict, Processor

from app.core.config import settings


def add_app_context(logger: Any, method_name: str, event_dict: EventDict) -> EventDict:
    """Add application context to all log entries."""
    event_dict["app"] = "netadmin-monitor"
    event_dict["version"] = "0.1.0"
    event_dict["environment"] = "development" if settings.APP_DEBUG else "production"
    return event_dict


def filter_sensitive_data(logger: Any, method_name: str, event_dict: EventDict) -> EventDict:
    """Filter sensitive data from logs."""
    sensitive_keys = {
        "password", "secret", "token", "api_key", "apikey",
        "authorization", "cookie", "session", "credential",
        "private_key", "ssh_key", "snmp_community",
    }
    
    def _filter(obj: Any, path: str = "") -> Any:
        if isinstance(obj, dict):
            return {
                k: _filter(v, f"{path}.{k}") if path else _filter(v, k)
                for k, v in obj.items()
                if k.lower() not in sensitive_keys
            }
        elif isinstance(obj, list):
            return [_filter(item, path) for item in obj]
        elif isinstance(obj, str) and len(obj) > 100:
            # Truncate long strings (potential secrets)
            return obj[:100] + "...[truncated]"
        return obj
    
    return _filter(event_dict)


def setup_logging() -> None:
    """Configure structured logging."""
    
    # Standard library logging
    logging.basicConfig(
        format="%(message)s",
        stream=sys.stdout,
        level=getattr(logging, settings.LOG_LEVEL.upper()),
    )
    
    # Configure structlog
    processors: list[Processor] = [
        structlog.contextvars.merge_contextvars,
        structlog.stdlib.add_logger_name,
        structlog.stdlib.add_log_level,
        structlog.stdlib.PositionalArgumentsFormatter(),
        structlog.processors.TimeStamper(fmt="iso", utc=False),
        structlog.processors.StackInfoRenderer(),
        structlog.dev.set_exc_info,
        add_app_context,
        filter_sensitive_data,
    ]
    
    if settings.LOG_FORMAT == "json":
        processors.append(structlog.processors.JSONRenderer())
    else:
        processors.append(structlog.dev.ConsoleRenderer(colors=True))
    
    structlog.configure(
        processors=processors,
        wrapper_class=structlog.stdlib.BoundLogger,
        logger_factory=structlog.stdlib.LoggerFactory(),
        cache_logger_on_first_use=True,
    )


def get_logger(name: str) -> structlog.BoundLogger:
    """Get a structured logger instance."""
    return structlog.get_logger(name)