# Backend Dockerfile - multi-stage (dev/prod)
FROM python:3.12-slim AS base

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential libpq-dev curl iputils-ping dnsutils netcat-openbsd \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements.txt requirements-dev.txt ./

# ============================================================
# DEVELOPMENT
# ============================================================
FROM base AS development
RUN pip install -r requirements-dev.txt
EXPOSE 8001

# ============================================================
# PRODUCTION
# ============================================================
FROM base AS production
RUN pip install -r requirements.txt
COPY ./app ./app
RUN groupadd -r appuser && useradd -r -g appuser appuser && chown -R appuser:appuser /app
USER appuser
EXPOSE 8001
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8001", "--workers", "4"]
