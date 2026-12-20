# Frontend Dockerfile - Multi-stage for dev/prod
FROM node:20-alpine AS base

WORKDIR /app

# Install dependencies only when package.json changes
COPY package.json package-lock.json* ./
RUN npm install --no-audit --no-fund

# ============================================================
# DEVELOPMENT STAGE
# ============================================================
FROM base AS development

# Copy source
COPY . .

EXPOSE 3000

CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0", "--port", "3000"]

# ============================================================
# PRODUCTION BUILD STAGE
# ============================================================
FROM base AS builder

COPY . .
RUN npm run build

# ============================================================
# PRODUCTION STAGE - Nginx
# ============================================================
FROM nginx:alpine AS production

COPY --from=builder /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]