from django.db import models
from django.db.models import Q


class Brand(models.Model):
    name = models.CharField(max_length=100, unique=True)


class Part(models.Model):
    class Category(models.TextChoices):
        FILTERS = "filters", "Фильтры"
        IGNITION = "ignition", "Зажигание"
        BRAKES = "brakes", "Тормозная система"

    brand = models.ForeignKey(Brand, on_delete=models.PROTECT, related_name="parts")
    article = models.CharField(max_length=60)
    name = models.CharField(max_length=140)
    article_key = models.TextField(editable=False)
    name_key = models.TextField(editable=False)
    category = models.CharField(max_length=24, choices=Category.choices)
    description = models.TextField(blank=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["brand", "article"], name="part_brand_article_key")]

    def save(self, *args, **kwargs):
        self.article_key = self.article.casefold()
        self.name_key = self.name.casefold()
        if kwargs.get("update_fields") is not None:
            keys = {"article": "article_key", "name": "name_key"}
            fields = set(kwargs["update_fields"])
            kwargs["update_fields"] = fields | {key for name, key in keys.items() if name in fields}
        super().save(*args, **kwargs)


class Supplier(models.Model):
    name = models.CharField(max_length=120, unique=True)


class Offer(models.Model):
    part = models.ForeignKey(Part, on_delete=models.CASCADE, related_name="offers")
    supplier = models.ForeignKey(Supplier, on_delete=models.PROTECT, related_name="offers")
    price = models.DecimalField(max_digits=12, decimal_places=2)
    stock = models.PositiveIntegerField()
    delivery_days = models.PositiveSmallIntegerField()

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["part", "supplier"], name="offer_part_supplier_key"),
            models.CheckConstraint(condition=Q(price__gt=0), name="offer_positive_price"),
        ]
