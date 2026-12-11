from urllib.parse import urljoin, urlsplit

from django.conf import settings
from django.core.paginator import Paginator
from django.db import connection
from django.db.models import Case, F, IntegerField, Min, Q, Value, When
from django.http import JsonResponse
from django.shortcuts import get_object_or_404, render
from django.views.decorators.http import require_safe

from .models import Brand, Part


def page_context():
    candidate = settings.CRM_SERVICE_URL
    try:
        parsed = urlsplit(candidate)
        enabled = parsed.scheme in ("https", "http") and parsed.hostname and not parsed.username and not parsed.password
    except ValueError:
        enabled = False
    return {
        "crm_url": candidate if enabled else "",
        "booking_url": urljoin(candidate.rstrip("/") + "/", "zapis/") if enabled else "",
        "demo_catalog": settings.DEMO_CATALOG,
    }


@require_safe
def health(request):
    with connection.cursor() as cursor:
        cursor.execute("SELECT 1")
    return JsonResponse({
        "status": "ok", "service": "autocontour-parts", "crmUrl": page_context()["crm_url"]
    })


@require_safe
def home(request):
    return render(request, "catalog/home.html", page_context())


@require_safe
def catalog(request):
    query = request.GET.get("q", "").strip()[:100]
    category = request.GET.get("category", "")
    brand = request.GET.get("brand", "")
    sort = request.GET.get("sort", "")
    term = query.casefold()

    parts = Part.objects.select_related("brand").annotate(
        from_price=Min("offers__price", filter=Q(offers__stock__gt=0)),
        fastest_delivery=Min("offers__delivery_days", filter=Q(offers__stock__gt=0)),
    )
    if term:
        parts = parts.filter(Q(article_key__contains=term) | Q(name_key__contains=term))
    if category in Part.Category.values:
        parts = parts.filter(category=category)
    else:
        category = ""
    if brand.isascii() and brand.isdecimal() and len(brand) <= 18:
        parts = parts.filter(brand_id=int(brand))
    else:
        brand = ""
    if sort == "price":
        parts = parts.order_by(F("from_price").asc(nulls_last=True), "name", "id")
    elif sort == "delivery":
        parts = parts.order_by(F("fastest_delivery").asc(nulls_last=True), "name", "id")
    elif term:
        parts = parts.order_by(
            Case(When(article_key=term, then=Value(0)), default=Value(1), output_field=IntegerField()),
            "name",
            "id",
        )
    else:
        parts = parts.order_by("name", "id")

    return render(request, "catalog/catalog.html", {
        **page_context(),
        "query": query,
        "category": category,
        "categories": Part.Category.choices,
        "brand": brand,
        "brands": Brand.objects.order_by("name"),
        "sort": sort,
        "page": Paginator(parts, 24).get_page(request.GET.get("page")),
    })


@require_safe
def detail(request, part_id):
    part = get_object_or_404(Part.objects.select_related("brand"), pk=part_id)
    offers = part.offers.select_related("supplier").order_by("price", "delivery_days", "id")
    return render(request, "catalog/detail.html", {**page_context(), "part": part, "offers": offers})
