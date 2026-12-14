import assert from "node:assert/strict";

const [origin, ...extra] = process.argv.slice(2);
const localWithPort = /^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):[1-9]\d{0,4}\/?$/;
assert.ok(!extra.length && localWithPort.test(origin) && URL.canParse(origin),
  "Usage: node scripts/verify-mobis-catalog.mjs http://127.0.0.1:<port>");

const base = new URL(origin);
// Connect to loopback directly even when the caller uses the localhost name.
if (base.hostname === "localhost") base.hostname = "127.0.0.1";

const importedArticles = ["54813-3X000", "58101-2YA50", "97133-F2100"];
// Descriptive positions from the published schemes, with synthetic serial numbers.
const fixtures = [
  {
    vin: "XWEPC813DD0999999", model: "Sportage", year: 2013, variant: "sportage-sl-d4ha-4wd-at",
    matches: ["28113-2S000", "49500-3W000"], excludes: ["49500-3W100", "97133-F2100"]
  },
  {
    vin: "U5YPC813CDL999999", model: "Sportage", year: 2013, variant: "sportage-sl-d4ha-4wd-mt",
    matches: ["28113-2S000", "49500-3W100"], excludes: ["49500-3W000", "26320-2F100"]
  },
  {
    vin: "U5YPC813BDL999999", model: "Sportage", year: 2013, variant: "sportage-sl-d4ha-2wd",
    matches: [], excludes: ["28113-2S000", "49500-3W000", "49500-3W100"]
  },
  {
    vin: "Z94CB41AADR000001", model: "Rio", year: 2013, variant: "rio-qb-g4fa",
    matches: ["28113-1R100"], excludes: ["26300-02503", "54813-3X000"]
  },
  {
    vin: "Z94CB51BBHR000001", model: "Rio", year: 2017, variant: "rio-qb-g4fc",
    matches: ["28113-1R100"], excludes: ["26300-02503"]
  },
  {
    vin: "Z94C241AAHR000001", model: "Rio", year: 2017, variant: "rio-fb-g4lc",
    matches: ["26300-02503"], excludes: ["28113-1R100", "26300-35505"]
  },
  {
    vin: "Z94C251BBNR000001", model: "Rio", year: 2022, variant: "rio-fb-g4fg",
    matches: ["26300-35505"], excludes: ["26300-02503"]
  },
  {
    vin: "3KPA24AD0PE000001", model: "Rio", year: 2023, variant: "rio-sc-gamma-ii",
    matches: ["28113-H9100"], excludes: ["28113-1R100", "26300-02503"]
  }
];

async function request(path, data) {
  const url = new URL(path, base);
  assert.equal(url.origin, base.origin);
  const response = await fetch(url, {
    redirect: "error", signal: AbortSignal.timeout(15_000),
    ...(data && {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data)
    })
  });
  assert.equal(response.status, 200, path.split("?")[0]);
  assert.match(response.headers.get("content-type") ?? "", /^application\/json\b/i, path.split("?")[0]);
  return response.json();
}

function catalog(query = {}) {
  return request(`/api/shop/catalog?${new URLSearchParams(query)}`);
}

function articleKey(article) {
  return article.toUpperCase().replaceAll(/[^A-Z0-9]/g, "");
}

function exactParts(page, article) {
  return page.parts.filter(part => articleKey(part.article) === articleKey(article));
}

function checkPlaceholder(part, article) {
  assert.equal(part.demo, false, article);
  assert.equal(part.origin, "ORIGINAL", article);
  assert.equal(part.photoSet, null, `Unexpected stock photo set for ${article}`);
  assert.deepEqual(part.photos ?? [], [], `Unexpected product photo for ${article}`);
}

const first = await catalog();
assert.ok(Number.isInteger(first.total) && first.total >= 3000, `Catalog total: ${first.total}`);
assert.equal(first.page, 1);
assert.equal(first.parts.length, 100);
const second = await catalog({ page: "2" });
assert.equal(second.total, first.total);
assert.equal(second.page, 2);
assert.equal(second.parts.length, 100);
const firstIds = new Set(first.parts.map(part => part.id));
assert.ok(second.parts.every(part => !firstIds.has(part.id)), "Catalog page 2 repeats items from page 1");

for (const article of importedArticles) {
  const withHyphen = exactParts(await catalog({ q: article }), article);
  const withoutHyphen = exactParts(await catalog({ q: articleKey(article) }), article);
  assert.equal(withHyphen.length, 1, `Exact search by ${article}`);
  assert.deepEqual(withoutHyphen.map(part => part.id), withHyphen.map(part => part.id),
    `Exact search without hyphen for ${article}`);
  const [part] = withHyphen;
  assert.ok(Number.isInteger(part.id) && part.id > 0, article);
  checkPlaceholder(part, article);
  const detail = await request(`/api/shop/catalog/parts/${part.id}`);
  assert.equal(detail.part.id, part.id);
  assert.equal(articleKey(detail.part.article), articleKey(article));
  checkPlaceholder(detail.part, article);
}

let exactFitMatches = 0;
let exactFitExclusions = 0;
for (const { vin, model, year, variant, matches, excludes } of fixtures) {
  const { vehicle, source } = await request("/api/shop/vehicles/vin", { vin });
  assert.equal(source, "type-approval", variant);
  assert.deepEqual(vehicle, { make: "Kia", model, year, variant });
  const fitQuery = { fit: "vin", vehicles: JSON.stringify([vehicle]) };
  for (const article of matches) {
    const parts = exactParts(await catalog({ ...fitQuery, q: article }), article);
    assert.ok(parts.some(part => part.origin === "ORIGINAL" && part.fits.some(fit =>
      fit.make === "Kia" && fit.model === model && fit.variant === variant && fit.verificationRequired &&
      (fit.fromYear === null || fit.fromYear <= year) && (fit.toYear === null || fit.toYear >= year)
    )), `Missing ${article} for ${variant} (${year})`);
    exactFitMatches++;
  }
  for (const article of excludes) {
    const parts = exactParts(await catalog({ ...fitQuery, q: article }), article);
    assert.equal(parts.length, 0, `Unexpected ${article} for ${variant} (${year})`);
    exactFitExclusions++;
  }
}

console.log(JSON.stringify({
  status: "passed", total: first.total, pageSize: first.parts.length, importedArticles,
  vinVariants: fixtures.map(({ variant }) => variant), exactFitMatches, exactFitExclusions
}, null, 2));
