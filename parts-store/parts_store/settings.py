import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
SECRET_KEY = os.environ["PARTS_SECRET_KEY"]
DEBUG = False
ALLOWED_HOSTS = ["localhost", "127.0.0.1"]
ALLOWED_HOSTS.extend(
    host.strip()
    for host in os.environ.get("PARTS_ALLOWED_HOSTS", "").split(",")
    if host.strip()
)

INSTALLED_APPS = ["django.contrib.staticfiles", "catalog"]
MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]
ROOT_URLCONF = "parts_store.urls"
TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "APP_DIRS": True,
        "OPTIONS": {"context_processors": ["django.template.context_processors.request"]},
    }
]
DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.postgresql",
        "HOST": os.environ.get("PARTS_DB_HOST", "127.0.0.1"),
        "PORT": os.environ.get("PARTS_DB_PORT", "5432"),
        "NAME": os.environ.get("PARTS_DB_NAME", "autocontour_parts"),
        "USER": os.environ.get("PARTS_DB_USER", "parts"),
        "PASSWORD": os.environ.get("PARTS_DB_PASSWORD", ""),
        "OPTIONS": {"connect_timeout": 5},
    }
}

LANGUAGE_CODE = "ru-ru"
TIME_ZONE = "Europe/Moscow"
USE_TZ = True
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / ".static"
STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {"BACKEND": "whitenoise.storage.CompressedManifestStaticFilesStorage"},
}

CRM_SERVICE_URL = os.environ.get("CRM_SERVICE_URL", "").strip()
DEMO_CATALOG = os.environ.get("PARTS_DEMO_CATALOG") == "true"
