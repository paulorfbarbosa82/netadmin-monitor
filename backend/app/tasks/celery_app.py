"""
NetAdmin Monitor - Celery application
Broker/result backend come from REDIS_URL. Add periodic jobs to beat_schedule as
sync/discovery tasks are implemented.
"""
from celery import Celery

from app.core.config import settings

celery_app = Celery(
    "netadmin",
    broker=settings.celery_broker_url,
    backend=settings.celery_result_backend,
)
celery_app.conf.update(
    timezone=settings.APP_TIMEZONE,
    task_track_started=settings.CELERY_TASK_TRACK_STARTED,
    task_time_limit=settings.CELERY_TASK_TIME_LIMIT,
    worker_prefetch_multiplier=settings.CELERY_WORKER_PREFETCH_MULTIPLIER,
    worker_max_tasks_per_child=settings.CELERY_WORKER_MAX_TASKS_PER_CHILD,
    beat_schedule={},
)


@celery_app.task(name="netadmin.ping")
def ping() -> str:
    return "pong"
