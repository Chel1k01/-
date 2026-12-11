from django.urls import path

from catalog import views

urlpatterns = [
    path("", views.home, name="home"),
    path("catalog/", views.catalog, name="catalog"),
    path("catalog/<int:part_id>/", views.detail, name="part-detail"),
    path("health/", views.health, name="health"),
]
