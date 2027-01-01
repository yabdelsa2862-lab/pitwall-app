import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

/** Writes sw.js with the exact list of built files, so one online visit is enough to work offline. */
function serviceWorker(): Plugin {
  return {
    name: "pitwall-sw", apply: "build", enforce: "post",
    generateBundle(_, bundle) {
      const files = ["/", "/icon.svg", "/manifest.webmanifest", ...Object.keys(bundle).filter((f) => f !== "index.html" && !f.endsWith(".woff")).map((f) => `/${f}`)];
      const source = readFileSync("web/sw.js", "utf8");
      const version = createHash("sha256").update(files.join() + source).digest("hex").slice(0, 10);
      this.emitFile({ type: "asset", fileName: "sw.js", source: source.replace("__FILES__", JSON.stringify(files)).replace("__VERSION__", version) });
    },
  };
}

export default defineConfig({
  root: "web",
  plugins: [react(), serviceWorker()],
  build: { outDir: "../dist", emptyOutDir: true, assetsInlineLimit: 0 },
  server: { proxy: { "/api": "http://localhost:8787" } },
});
