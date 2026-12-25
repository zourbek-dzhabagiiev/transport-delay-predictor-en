# Two targets: api (backend + ml, Python standard library only) and web (the frontend build behind nginx).
# The api image holds synthetic data, which it generates during the build (scripts/generate_data.py).

FROM python:3.12-slim AS api
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY backend backend
COPY ml ml
COPY models models
COPY scripts scripts
RUN python -m scripts.generate_data
USER nobody
EXPOSE 8000 9201
CMD ["python", "-m", "backend.api", "--host", "0.0.0.0", "--ndtp-host", "0.0.0.0"]

FROM node:22-slim AS frontend
WORKDIR /app
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund --fetch-timeout=60000 --fetch-retries=5
COPY frontend .
RUN npm run build

FROM nginx:1.28-alpine AS web
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=frontend /app/dist /usr/share/nginx/html
