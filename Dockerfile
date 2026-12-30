# 1. Build the website
FROM node:24-slim AS website
WORKDIR /site
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend ./
RUN npm run build

# 2. Run the server, which also serves the website
FROM python:3.13-slim
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt "gunicorn>=23,<26"
COPY lifelink ./lifelink
COPY wsgi.py ./
COPY --from=website /site/dist ./frontend/dist

# Do not run as root. The database lives in a volume.
RUN useradd --create-home lifelink && mkdir /data && chown lifelink /data
USER lifelink
ENV DATABASE_PATH=/data/lifelink.db
VOLUME /data
EXPOSE 5000
HEALTHCHECK --interval=30s --timeout=3s CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:5000/api/health')"
CMD ["gunicorn", "--bind", "0.0.0.0:5000", "--workers", "2", "--threads", "4", "wsgi:app"]
