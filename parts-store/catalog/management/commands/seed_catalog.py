from decimal import Decimal

from django.core.management.base import BaseCommand
from django.db import transaction

from catalog.models import Brand, Offer, Part, Supplier

CATALOG = [
    ("AC-1014", "Масляный фильтр", Part.Category.FILTERS, "Сменный фильтр для системы смазки двигателя.", "650.00", "735.50"),
    ("AC-1020", "Воздушный фильтр", Part.Category.FILTERS, "Фильтрующий элемент системы впуска.", "950.00", "1040.00"),
    ("AC-1025", "Фильтр салона", Part.Category.FILTERS, "Фильтрующий элемент вентиляции салона.", "790.00", "850.00"),
    ("AC-2016", "Свеча зажигания", Part.Category.IGNITION, "Свеча для системы зажигания бензинового двигателя.", "500.00", "570.00"),
    ("AC-3020", "Передние тормозные колодки", Part.Category.BRAKES, "Комплект накладок для передней оси.", "2690.00", "2910.00"),
    ("AC-3075", "Тормозной диск", Part.Category.BRAKES, "Вентилируемый тормозной диск.", "2850.00", "3020.00"),
]


class Command(BaseCommand):
    help = "Add sample parts and offers for the defense demo."

    @transaction.atomic
    def handle(self, *args, **options):
        brand, _ = Brand.objects.get_or_create(name="Контур Деталь")
        suppliers = [
            Supplier.objects.get_or_create(name="Склад Север")[0],
            Supplier.objects.get_or_create(name="Склад Центр")[0],
        ]
        for article, name, category, description, first_price, second_price in CATALOG:
            part, _ = Part.objects.get_or_create(
                brand=brand,
                article=article,
                defaults={"name": name, "category": category, "description": description},
            )
            for supplier, price, stock, days in zip(suppliers, [first_price, second_price], [12, 4], [3, 1]):
                Offer.objects.get_or_create(
                    part=part, supplier=supplier,
                    defaults={"price": Decimal(price), "stock": stock, "delivery_days": days},
                )
        self.stdout.write(self.style.SUCCESS("Sample catalog is ready."))
