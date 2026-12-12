import { readFileSync } from "node:fs";
import { join } from "node:path";
import compression from "compression";
import express, { type Request } from "express";
import { getPageSeo, isSeoPagePath, publicSeoPaths, publicSeoRedirect, renderSeoHtml } from "../shared/seo";

function parseOrigin(value: string) {
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:") &&
      !url.username && !url.password && url.pathname === "/" && !url.search && !url.hash &&
      /^[a-z0-9.\[\]:-]+$/i.test(url.hostname) ? url.origin : undefined;
  } catch {
    return undefined;
  }
}

function requestOrigin(request: Request) {
  const host = request.get("Host");
  return host && parseOrigin(`${request.protocol}://${host}`) || `http://127.0.0.1:${process.env.PORT ?? 8080}`;
}

const publicDataPaths = new Set([
  "/api/services", "/api/service-reviews", "/api/shop/catalog", "/api/slots", "/api/slots/nearest", "/api/work-schedule"
]);

export function publicSite(clientDir: string) {
  const configuredUrl = process.env.PUBLIC_SITE_URL?.trim() || process.env.RENDER_EXTERNAL_URL?.trim();
  const configuredOrigin = configuredUrl && parseOrigin(configuredUrl);
  if (configuredUrl && !configuredOrigin) throw new Error("The public site URL must be an HTTP(S) origin without a path, query, or fragment.");

  const template = readFileSync(join(clientDir, "index.html"), "utf8");
  const router = express.Router();
  router.use(compression({
    filter(request, response) {
      const path = request.path.replace(/\/$/, "");
      if (request.headers.range || (request.method !== "GET" && request.method !== "HEAD")) return false;
      if (path.toLowerCase() === "/api" || path.toLowerCase().startsWith("/api/")) {
        if (!publicDataPaths.has(path)) return false;
      }
      return compression.filter(request, response);
    }
  }));
  router.use((request, response, next) => {
    const path = request.path;
    if (/^\/api(?:\/|$)/i.test(path)) {
      response.set("X-Robots-Tag", "noindex");
      return next();
    }
    if (request.method !== "GET" && request.method !== "HEAD") return next();
    const origin = configuredOrigin || requestOrigin(request);
    if (path === "/robots.txt") {
      return response.type("text/plain").send(`User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`);
    }
    if (path === "/sitemap.xml") {
      const urls = publicSeoPaths.map(item => `  <url><loc>${new URL(item, origin).href}</loc></url>`).join("\n");
      return response.type("application/xml").send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
    }
    const redirect = /^\/index\.html$/i.test(path) ? "/" : publicSeoRedirect(path);
    const queryAt = request.originalUrl.indexOf("?");
    const query = queryAt === -1 ? "" : request.originalUrl.slice(queryAt);
    if (redirect) return response.redirect(301, redirect.includes("#") ? redirect : redirect + query);
    if (!isSeoPagePath(path)) return next();

    const url = new URL(origin);
    url.pathname = path;
    url.search = query;
    const page = getPageSeo(url, origin);
    if (page.robots) response.set("X-Robots-Tag", page.robots);
    return response.type("html").send(renderSeoHtml(template, url, origin));
  });

  router.use("/assets", express.static(join(clientDir, "assets"), { index: false, immutable: true, maxAge: "1y" }));
  router.use(express.static(clientDir, { index: false, maxAge: "1d" }));
  return router;
}
