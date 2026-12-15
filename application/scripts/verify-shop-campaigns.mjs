import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const [origin, mode, ...extra] = process.argv.slice(2);
assert.ok(origin && !extra.length && (mode === undefined || mode === "--checkout"),
  "Usage: node scripts/verify-shop-campaigns.mjs <origin> [--checkout]");
const base = new URL(origin);
if (mode === "--checkout") {
  assert.ok(base.protocol === "http:" && base.hostname === "127.0.0.1" && base.port,
    "Checkout verification requires a dedicated local test server.");
}

const demoWarehouse = "АвтоКонтур · учебный склад";
const discountByCategory = { filters: 15, ignition: 15, brakes: 12, suspension: 10, electrical: 8, other: 5 };
const sale = offer => offer.active && offer.supplier.active && offer.stock > 0 && offer.compareAtPrice > offer.price;
const inStock = part => part.offers.some(offer => offer.active && offer.supplier.active && offer.stock > 0);

async function request(path, { status = 200, ...options } = {}) {
  const response = await fetch(new URL(path, base), { redirect: "error", signal: AbortSignal.timeout(25_000), ...options });
  assert.equal(response.status, status, `Unexpected status on ${path}`);
  return response.json();
}

function catalog(filters) {
  return request("/api/shop/catalog?" + new URLSearchParams(filters));
}

async function pages(filters = {}) {
  const first = await catalog(filters);
  const items = [...first.parts];
  for (let page = 2; items.length < first.total; page++) {
    const next = await catalog({ ...filters, page });
    assert.equal(next.page, page);
    assert.ok(next.parts.length > 0, "Empty page before end of results");
    items.push(...next.parts);
  }
  assert.equal(new Set(items.map(item => item.id)).size, first.total);
  assert.equal(items.length, first.total);
  return { items, pickup: first.pickupPoints[0] };
}

const { items, pickup } = await pages();
assert.ok(items.length >= 3000, "Expected the full catalogue");
const unavailable = items.filter(part => !inStock(part));
assert.ok(unavailable.length >= 15 && unavailable.length <= 20, `Out of stock: ${unavailable.length}`);
const { items: saleParts } = await pages({ promo: "yes" });
assert.deepEqual(new Set(saleParts.map(part => part.id)),
  new Set(items.filter(part => part.offers.some(sale)).map(part => part.id)));

const discounts = {};
for (const [category, percent] of Object.entries(discountByCategory)) {
  const categoryParts = await catalog({ promo: "yes", category });
  assert.ok(categoryParts.total > 0 && categoryParts.parts.every(part => part.category === category && part.offers.some(sale)), category);
  const offers = saleParts.filter(part => part.category === category).flatMap(part => part.offers.filter(offer =>
    offer.supplier.name === demoWarehouse && sale(offer)));
  assert.ok(offers.length > 0 && offers.every(offer =>
    Math.round(100 * (offer.compareAtPrice - offer.price) / offer.compareAtPrice) === percent), category);
  discounts[category] = { percent, offers: offers.length };
}

if (mode === "--checkout") {
  const discountedPart = saleParts.find(part => part.offers.some(offer => offer.supplier.name === demoWarehouse && sale(offer)));
  const discountedOffer = discountedPart.offers.find(offer => offer.supplier.name === demoWarehouse && sale(offer));
  const unavailablePart = unavailable.find(part => part.offers.some(offer => offer.supplier.name === demoWarehouse && offer.stock === 0));
  const zeroOffer = unavailablePart.offers.find(offer => offer.supplier.name === demoWarehouse && offer.stock === 0);

  function checkout(offer, quantity, status) {
    return request("/api/shop/orders", {
      method: "POST",
      headers: { "content-type": "application/json", origin: base.origin },
      body: JSON.stringify({
        key: randomUUID(), name: "Проверка акции", phone: "+79990000001", method: "PICKUP", pickupId: pickup.id,
        acknowledgeFit: true, items: [{ offerId: offer.id, expectedPrice: offer.price, quantity }],
      }),
      status,
    });
  }

  const order = await checkout(discountedOffer, 2, 201);
  assert.equal(order.items[0].unitPrice, discountedOffer.price);
  assert.equal(order.total, Math.round(discountedOffer.price * 200) / 100);
  const { part: after } = await request(`/api/shop/catalog/parts/${discountedPart.id}`);
  assert.equal(after.offers.find(offer => offer.id === discountedOffer.id).stock, discountedOffer.stock - 2);
  await checkout(zeroOffer, 1, 409);
}

console.log(JSON.stringify({
  status: "passed", total: items.length, available: items.length - unavailable.length, unavailable: unavailable.length,
  promotionalProducts: saleParts.length, warehouseDiscounts: discounts,
  checkout: mode === "--checkout" ? "discounted total, stock decrement, out-of-stock rejection" : "read-only",
}, null, 2));
