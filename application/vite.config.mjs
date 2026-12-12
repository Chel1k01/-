import { defineConfig } from "vite";

export default defineConfig(({ mode }) => ({
  esbuild: { jsx: "automatic" },
  build: { outDir: mode === "pages" ? "dist/pages" : "dist/client" },
  ...(mode === "pages" && {
    envDir: false,
    envPrefix: "VITE_PAGES_",
    plugins: [{
      name: "autocontour-pages-entry",
      transformIndexHtml: {
        order: "pre",
        handler(html) { return html.replace("/client/main.tsx", "/client/pages.tsx"); }
      }
    }]
  })
}));
