import assert from "node:assert/strict";
import { request as requestHttp } from "node:http";
import { request as requestHttps } from "node:https";
import { brotliDecompressSync, gunzipSync } from "node:zlib";

const origin = new URL(process.argv[2] ?? "http://127.0.0.1:8794");
assert.ok(["http:", "https:"].includes(origin.protocol) && origin.href === origin.origin + "/",
  "Pass the site origin, such as http://127.0.0.1:8794.");
const request = origin.protocol === "https:" ? requestHttps : requestHttp;
const publicPaths = ["/", "/uslugi/", "/avtozapchasti/", "/zapis/", "/faq/", "/o-servise/", "/usloviya-zapisi/",
  "/politika-konfidencialnosti/"];
const privatePaths = ["/vhod/", "/kabinet/", "/zhurnal/", "/avtozapchasti/?view=cart", "/avtozapchasti/?view=checkout",
  "/avtozapchasti/?view=garage", "/avtozapchasti/?view=orders"];

function get(path, acceptEncoding = "identity") {
  return new Promise((resolve, reject) => {
    const outgoing = request(new URL(path, origin), { headers: { "accept-encoding": acceptEncoding } }, incoming => {
      const chunks = [];
      incoming.on("data", chunk => chunks.push(chunk));
      incoming.on("error", reject);
      incoming.on("end", () => {
        const { headers, statusCode } = incoming;
        const raw = Buffer.concat(chunks);
        const encoding = headers["content-encoding"];
        try {
          const body = encoding === "br" ? brotliDecompressSync(raw) : encoding === "gzip" ? gunzipSync(raw) : raw;
          resolve({ status: statusCode, headers, body, bytes: raw.length });
        } catch (error) {
          reject(error);
        }
      });
    });
    outgoing.on("error", reject);
    outgoing.setTimeout(15000, () => outgoing.destroy(new Error(`Request timed out: ${path}`)));
    outgoing.end();
  });
}

function htmlAttribute(html, tag, attribute, key, value) {
  const tags = html.match(new RegExp(`<${tag}\\b[^>]*>`, "gi")) ?? [];
  const selector = ` ${attribute}="${key}"`;
  const matches = tags.filter(candidate => candidate.includes(selector));
  assert.equal(matches.length, 1, `${tag}[${attribute}="${key}"] must occur exactly once.`);
  const field = matches[0].match(new RegExp(`\\s${value}="([^"]+)"`, "i"));
  assert.ok(field, `${selector.trim()} must have a value for ${value}.`);
  return field[1];
}

function json(response, path) {
  assert.equal(response.status, 200, path);
  assert.match(response.headers["content-type"] ?? "", /^application\/json\b/i, path);
  return JSON.parse(response.body.toString("utf8"));
}

function assertCompressed(response, encoding, path) {
  assert.equal(response.status, 200, path);
  assert.equal(response.headers["content-encoding"], encoding, path);
  assert.match(response.headers.vary ?? "", /(?:^|,)\s*accept-encoding\s*(?:,|$)/i, path);
}

const health = json(await get("/api/health"), "/api/health");
assert.equal(health.status, "ok");
const [robots, sitemap] = await Promise.all([get("/robots.txt"), get("/sitemap.xml")]);
assert.equal(robots.status, 200);
assert.match(robots.headers["content-type"] ?? "", /^text\/plain\b/i);
assert.ok(robots.body.toString("utf8").split(/\r?\n/).includes(`Sitemap: ${new URL("/sitemap.xml", origin).href}`));
assert.equal(sitemap.status, 200);
assert.match(sitemap.headers["content-type"] ?? "", /^application\/xml\b/i);
const sitemapUrls = [...sitemap.body.toString("utf8").matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
assert.deepEqual(sitemapUrls.toSorted(), publicPaths.map(path => new URL(path, origin).href).toSorted());

const titles = new Set();
const descriptions = new Set();
for (const path of publicPaths) {
  const response = await get(path);
  const html = response.body.toString("utf8");
  const canonical = new URL(path, origin).href;
  assert.equal(response.status, 200, path);
  assert.match(response.headers["content-type"] ?? "", /^text\/html\b/i, path);
  assert.doesNotMatch(response.headers["x-robots-tag"] ?? "", /noindex/i, path);
  const pageTitles = [...html.matchAll(/<title\b[^>]*>([^<]+)<\/title>/gi)].map(match => match[1]);
  assert.equal(pageTitles.length, 1, path);
  const [title] = pageTitles;
  assert.ok(title?.trim().length, path);
  const description = htmlAttribute(html, "meta", "name", "description", "content");
  assert.equal(htmlAttribute(html, "link", "rel", "canonical", "href"), canonical);
  assert.equal(htmlAttribute(html, "meta", "property", "og:url", "content"), canonical);
  assert.equal(htmlAttribute(html, "meta", "property", "og:title", "content"), title);
  assert.equal(htmlAttribute(html, "meta", "property", "og:description", "content"), description);
  assert.equal(htmlAttribute(html, "meta", "property", "og:image", "content"),
    new URL("/images/autocontour-social.jpg", origin).href);
  titles.add(title);
  descriptions.add(description);
}
assert.equal(titles.size, publicPaths.length, "Public titles must be unique.");
assert.equal(descriptions.size, publicPaths.length, "Public descriptions must be unique.");
const socialImage = await get("/images/autocontour-social.jpg");
assert.equal(socialImage.status, 200);
assert.match(socialImage.headers["content-type"] ?? "", /^image\/jpeg\b/i);
assert.equal(socialImage.body.subarray(0, 2).toString("hex"), "ffd8", "Open Graph image should be JPEG.");

for (const path of privatePaths) {
  const response = await get(path);
  const html = response.body.toString("utf8");
  assert.equal(response.status, 200, path);
  assert.match(response.headers["x-robots-tag"] ?? "", /(?:^|,)\s*noindex\s*(?:,|$)/i, path);
  assert.match(htmlAttribute(html, "meta", "name", "robots", "content"), /noindex/i, path);
  assert.doesNotMatch(html, /<link\b[^>]+rel="canonical"|<meta\b[^>]+property="og:url"/i, path);
}
for (const [path, destination] of [["/index.html", "/"], ["/ceny/?q=Kia", "/uslugi/?q=Kia"], ["/kontakty/", "/#kontakty"]]) {
  const response = await get(path);
  assert.equal(response.status, 301, path);
  assert.equal(response.headers.location, destination, path);
}
assert.equal((await get("/page-that-does-not-exist")).status, 404);
const filtered = await get("/avtozapchasti/?q=Kia");
assert.equal(htmlAttribute(filtered.body.toString("utf8"), "link", "rel", "canonical", "href"),
  new URL("/avtozapchasti/", origin).href);

const home = await get("/");
const entry = home.body.toString("utf8").match(/<script\b[^>]*\ssrc="(\/assets\/[^"]+\.js)"/i)?.[1];
assert.ok(entry, "The homepage must link the built client entry.");
for (const path of [entry, "/api/shop/catalog"]) {
  const [plain, br, gzip] = await Promise.all([get(path), get(path, "br"), get(path, "gzip")]);
  assert.equal(plain.status, 200, path);
  assert.equal(plain.headers["content-encoding"], undefined, path);
  assertCompressed(br, "br", path);
  assertCompressed(gzip, "gzip", path);
  if (path === entry) {
    assert.deepEqual(br.body, plain.body);
    assert.deepEqual(gzip.body, plain.body);
  } else {
    for (const response of [plain, br, gzip]) {
      const catalog = json(response, path);
      assert.ok(Array.isArray(catalog.parts) && catalog.parts.length > 0, "The public catalog must contain parts.");
    }
  }
  console.log(`${path}: ${plain.bytes} B identity, ${br.bytes} B Brotli, ${gzip.bytes} B gzip`);
}
console.log(`Site smoke checks passed for ${origin.origin}.`);
