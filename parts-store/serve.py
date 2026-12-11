import os

from django.core.wsgi import get_wsgi_application
from waitress import serve

if __name__ == "__main__":
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "parts_store.settings")
    serve(
        get_wsgi_application(),
        host=os.environ.get("PARTS_BIND_HOST", "127.0.0.1"),
        port=int(os.environ.get("PARTS_PORT", "8795")),
    )
