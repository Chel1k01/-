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
    matches: [
      "28113-2S000", "49500-3W000", "21355-2F000", "24386-2F000", "46321-3B000",
      "51715-3U000", "51716-3U000", "51718-26500", "51720-38110", "51750-3K000",
      "51752-07000", "51720-2J001", "52710-2E500", "52720-3W100", "54530-3S000", "54551-2S000",
      "58161-1H000", "55530-2S200", "35120-2A450", "36710-2F001", "22441-2F001"
    ],
    excludes: ["49500-3W100", "97133-F2100", "97133-F2000"]
  },
  {
    vin: "U5YPC813CDL999999", model: "Sportage", year: 2013, variant: "sportage-sl-d4ha-4wd-mt",
    matches: ["28113-2S000", "49500-3W100", "21355-2F000", "54551-2S000", "36710-2F001", "22441-2F001", "25287-2F000"],
    excludes: ["49500-3W000", "26320-2F100", "46321-3B000", "58161-1H000"]
  },
  {
    vin: "U5YPC813BDL999999", model: "Sportage", year: 2013, variant: "sportage-sl-d4ha-2wd",
    matches: [], excludes: ["28113-2S000", "49500-3W000", "49500-3W100", "46321-3B000", "52710-2E500"]
  },
  {
    vin: "Z94CB41AADR000001", model: "Rio", year: 2013, variant: "rio-qb-g4fa",
    matches: ["28113-1R100", "22441-2B002", "24321-2B000", "54813-3X000", "49542-1R001", "24431-2B000"],
    excludes: ["26300-02503", "25100-2B700", "97133-D3000", "97133-F2000"]
  },
  {
    vin: "Z94CB51BBHR000001", model: "Rio", year: 2017, variant: "rio-qb-g4fc",
    matches: ["28113-1R100", "22441-2B002", "24321-2B000", "25100-2B700", "98360-1R000"],
    excludes: ["26300-02503", "49542-1R001"]
  },
  {
    vin: "Z94C241AAHR000001", model: "Rio", year: 2017, variant: "rio-fb-g4lc",
    matches: ["26300-02503", "97133-D3000", "58732-H8000", "54530-0U000", "98350-H5000"],
    excludes: ["28113-1R100", "26300-35505", "24321-2B000", "56820-4L000"]
  },
  {
    vin: "Z94C251BBNR000001", model: "Rio", year: 2022, variant: "rio-fb-g4fg",
    matches: ["26300-35505", "97133-D3000", "58732-H8000", "98360-H5000", "58302-3QA10"],
    excludes: ["26300-02503", "22441-2B002", "98360-1R000"]
  },
  {
    vin: "3KPA24AD0PE000001", model: "Rio", year: 2023, variant: "rio-sc-gamma-ii",
    matches: [
      "28113-H9100", "25336-C8000", "51752-07000", "97133-F2000", "58738-H8000", "58738-H8300",
      "56820-H8000", "18790-01110", "21443-2B020", "22224-2B001", "25330-B1000"
    ],
    excludes: ["28113-1R100", "26300-02503", "97133-D3000", "55117-1G100", "43870-26001"]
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

function checkImportedPart(part, article) {
  assert.equal(part.demo, false, article);
  assert.equal(part.origin, "ORIGINAL", article);
  assert.equal(part.photoSet, article === "58101-2YA50" ? "ref-brake-pads-car" : null, article);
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
  checkImportedPart(part, article);
  const detail = await request(`/api/shop/catalog/parts/${part.id}`);
  assert.equal(detail.part.id, part.id);
  assert.equal(articleKey(detail.part.article), articleKey(article));
  checkImportedPart(detail.part, article);
}

const illustratedParts = [
  { article: "24321-2B000", photoSet: "timing-chain", file: "timing-chain.jpg" },
  { article: "52710-2E500", photoSet: "wheel-hub", file: "wheel-hub.jpg" },
  { article: "97133-D3000", photoSet: "cabin-filter", file: "cabin-filter-1.webp" },
  { article: "97133-F2000", photoSet: "cabin-filter", file: "cabin-filter-1.webp" },
  { article: "58101-2YA50", photoSet: "ref-brake-pads-car", file: "reference/brake-pads-car.jpg" },
  { article: "36710-2F001", photoSet: "ref-glow-plug", file: "reference/glow-plug.jpg" },
  { article: "98360-1R000", photoSet: "ref-wiper-blade", file: "reference/wiper-blade.jpg" },
];
for (const { article, photoSet, file } of illustratedParts) {
  const [part] = exactParts(await catalog({ q: article }), article);
  assert.equal(part.brand.name, "Hyundai / Kia Mobis", article);
  assert.equal(part.photoSet, photoSet, article);
  assert.deepEqual(part.photos ?? [], [], `Reference image is not a product photo: ${article}`);
  const image = await fetch(new URL(`/images/shop/${file}`, base), {
    redirect: "error", signal: AbortSignal.timeout(15_000),
  });
  assert.equal(image.status, 200, file);
  assert.match(image.headers.get("content-type") ?? "", /^image\/(?:jpeg|webp)\b/, file);
  assert.ok((await image.arrayBuffer()).byteLength > 0, file);
}

let exactFitMatches = 0;
let exactFitExclusions = 0;
const fitResults = [];
const newVinArticles = new Set();
for (const { vin, model, year, variant, matches, excludes } of fixtures) {
  const { vehicle, source } = await request("/api/shop/vehicles/vin", { vin });
  assert.equal(source, "type-approval", variant);
  assert.deepEqual(vehicle, { make: "Kia", model, year, variant });
  const fitQuery = { fit: "vin", vehicles: JSON.stringify([vehicle]) };
  const { parts: fullResults, total } = await catalog(fitQuery);
  assert.equal(fullResults.length, total, variant);
  fitResults.push({ variant, total, referencePhotoCards: fullResults.filter(part =>
    part.photoSet?.startsWith("ref-") || ["timing-chain", "wheel-hub"].includes(part.photoSet)
  ).length });
  for (const article of matches) {
    const parts = exactParts(await catalog({ ...fitQuery, q: article }), article);
    assert.ok(parts.some(part => part.origin === "ORIGINAL" && part.fits.some(fit =>
      fit.make === "Kia" && fit.model === model && fit.variant === variant && fit.verificationRequired &&
      (fit.fromYear === null || fit.fromYear <= year) && (fit.toYear === null || fit.toYear >= year)
    )), `Missing ${article} for ${variant} (${year})`);
    if (parts.some(part => part.brand.name === "Hyundai / Kia Mobis")) newVinArticles.add(article);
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
  vinVariants: fixtures.map(({ variant }) => variant), exactFitMatches, exactFitExclusions,
  newVinArticles: [...newVinArticles], illustratedArticles: illustratedParts.map(({ article }) => article), fitResults
}, null, 2));
