"""
NetAdmin Monitor - Main FastAPI Application
"""
import asyncio
from contextlib import asynccontextmanager
from typing import AsyncGenerator

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
import structlog

from app.core.config import settings
from app.core.database import db
from app.core.logging import setup_logging, get_logger
from app.core.migrate import apply_migrations
from app.core.bootstrap import ensure_admin, ensure_snmp_defaults
from app.core.interface_monitor import monitor_loop

logger = get_logger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    """Application lifespan manager."""
    # Startup
    setup_logging()
    logger.info("application_starting", version="0.1.0")
    
    # Initialize database
    db.init()
    logger.info("database_initialized")
    
    # Create TimescaleDB extensions and hypertables
    try:
        await db.create_extension("timescaledb")
        logger.info("timescaledb_extension_created")
    except Exception as e:
        logger.warning("timescaledb_extension_failed", error=str(e))
        
    # Idempotent app migrations (tables added after the initial init-scripts) + stale scan cleanup
    try:
        await apply_migrations()
        await ensure_admin()
        await ensure_snmp_defaults()
    except Exception as e:
        logger.error("migrations_failed", error=str(e))

    # Test connections
    healthy = await db.health_check()
    if healthy:
        logger.info("database_health_check_passed")
    else:
        logger.error("database_health_check_failed")

    # Periodic SNMP collection for interfaces marked as monitored
    monitor_task = asyncio.create_task(monitor_loop())

    yield

    # Shutdown
    logger.info("application_shutting_down")
    monitor_task.cancel()
    try:
        await monitor_task
    except asyncio.CancelledError:
        pass
    await db.close()


def create_app() -> FastAPI:
    """Create and configure FastAPI application."""
    
    app = FastAPI(
        title="NetAdmin Monitor",
        description="Network Equipment Management & Monitoring API",
        version="0.1.0",
        docs_url="/docs" if settings.APP_DEBUG else None,
        redoc_url="/redoc" if settings.APP_DEBUG else None,
        openapi_url="/openapi.json" if settings.APP_DEBUG else None,
        lifespan=lifespan,
    )
    
    # Middleware
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.APP_CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    
    app.add_middleware(GZipMiddleware, minimum_size=1000)
    
    # Request logging middleware
    @app.middleware("http")
    async def log_requests(request: Request, call_next):
        import time
        start = time.time()
        
        # Process request
        response = await call_next(request)
        
        # Log
        duration = (time.time() - start) * 1000
        logger.info(
            "http_request",
            method=request.method,
            path=request.url.path,
            status_code=response.status_code,
            duration_ms=round(duration, 2),
        )
        
        return response
        
    # Exception handlers
    @app.exception_handler(Exception)
    async def global_exception_handler(request: Request, exc: Exception):
        logger.exception(
            "unhandled_exception",
            path=request.url.path,
            method=request.method,
            error=str(exc),
        )
        return JSONResponse(
            status_code=500,
            content={"detail": "Internal server error"},
        )
        
    # Health check
    @app.get("/health")
    async def health_check():
        db_healthy = await db.health_check()
        return {
            "status": "healthy" if db_healthy else "degraded",
            "database": "connected" if db_healthy else "disconnected",
            "version": "0.1.0",
        }
        
    @app.get("/ready")
    async def readiness_check():
        """Kubernetes readiness probe."""
        db_healthy = await db.health_check()
        if not db_healthy:
            return Response(status_code=503, content="Database not ready")
        return {"status": "ready"}
        
    # Root
    @app.get("/")
    async def root():
        return {
            "name": "NetAdmin Monitor",
            "version": "0.1.0",
            "docs": "/docs",
            "health": "/health",
        }
        
    # Include API routes
    from app.api.v1 import api_router
    app.include_router(api_router, prefix="/api/v1")
    
    return app


app = create_app()