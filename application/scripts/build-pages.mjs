import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { build } from "vite";
import { publicSeoPaths, renderSeoHtml } from "../shared/seo.ts";

const requested = new URL(process.argv[2] ?? "https://chel1k01.github.io/-/");
if (!["https:", "http:"].includes(requested.protocol) || requested.username || requested.password ||
    requested.search || requested.hash || !/^\/(?:[A-Za-z0-9._-]+\/)*$/.test(requested.pathname)) {
  throw new Error("Specify the public Pages URL ending with a slash.");
}
const { origin, pathname: basePath } = requested;
const outDir = "dist/pages";
await build({ mode: "pages", base: basePath, configLoader: "native" });

const index = await readFile(join(outDir, "index.html"), "utf8");
if (!index.includes("<!-- seo:start -->")) throw new Error("Pages HTML has no SEO placeholder.");
const seo = { basePath, demo: true };
const render = path => renderSeoHtml(index, new URL(path, origin), origin, seo);
for (const path of [...publicSeoPaths, "/ceny/", "/kontakty/"]) {
  const dir = join(outDir, path.slice(1));
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, "index.html"), render(path));
}
await writeFile(join(outDir, "404.html"), render("/404.html"));
const urls = publicSeoPaths.filter(path => path !== "/zapis/")
  .map(path => `  <url><loc>${new URL(path.slice(1), requested).href}</loc></url>`).join("\n");
await writeFile(join(outDir, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
await writeFile(join(outDir, "robots.txt"), `User-agent: *\nAllow: /\n\nSitemap: ${new URL("sitemap.xml", requested).href}\n`);
await writeFile(join(outDir, ".nojekyll"), "");
console.log(`Pages build ready for ${requested.href} at ${outDir}.`);
