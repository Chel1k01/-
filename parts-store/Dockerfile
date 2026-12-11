FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt \
    && adduser --system --group parts && chown parts:parts /app
COPY manage.py serve.py ./
COPY parts_store/ ./parts_store/
COPY catalog/ ./catalog/
USER parts
EXPOSE 8080
CMD ["sh", "-c", "set -e; python manage.py migrate --noinput; if [ \"$PARTS_DEMO_CATALOG\" = true ]; then python manage.py seed_catalog; fi; python manage.py collectstatic --noinput; exec python serve.py"]
