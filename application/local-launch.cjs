const { spawn } = require("node:child_process");
const { run: startApp } = require("./dist/server/server/main.js");
const { db } = require("./dist/server/server/auth.js");

const url = `http://127.0.0.1:${process.env.PORT}/`;
const checkOnly = process.argv.includes("--check");
const noBrowser = checkOnly || process.argv.includes("--no-browser");
const withStore = process.argv.includes("--with-store");
async function run() {
  const app = await startApp();
  console.log(`AutoContour: ${url} (Ctrl+C to stop)`);
  if (checkOnly) {
    try {
      const health = await fetch(url + "api/health", { signal: AbortSignal.timeout(2000) });
      if (!health.ok) throw new Error("The CRM health check failed.");
      if (withStore) {
        const response = await fetch(url + "api/parts-store", { signal: AbortSignal.timeout(2000) });
        const store = await response.json();
        if (!response.ok || store.url !== process.env.PARTS_STORE_URL ||
            store.catalogUrl !== process.env.PARTS_STORE_CATALOG_URL) {
          throw new Error("The CRM did not expose the configured catalog.");
        }
        const catalog = await fetch(store.catalogUrl, { signal: AbortSignal.timeout(3000) });
        if (!catalog.ok) throw new Error("The configured catalog did not respond.");
        console.log("CRM and parts catalog are connected.");
      }
    } finally {
      await app.close();
      await db.$disconnect();
    }
    return;
  }
  if (!noBrowser) {
    const page = withStore ? url + "avtozapchasti/" : url;
    const browser = spawn("rundll32.exe", ["url.dll,FileProtocolHandler", page], { stdio: "ignore", windowsHide: true });
    browser.once("error", () => console.error(`Open ${page} in your browser.`));
    browser.unref();
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
