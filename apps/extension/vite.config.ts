import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { fileURLToPath, URL } from "node:url";
import { readFileSync, writeFileSync } from "node:fs";
import { build, loadEnv } from "vite";

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    {
      name: "classic-content-script",
      apply: "build",
      async closeBundle() {
        // Manifest content scripts are classic scripts and cannot import shared chunks.
        await build({
          configFile: false,
          publicDir: false,
          mode,
          build: {
            outDir: fileURLToPath(new URL("./dist", import.meta.url)),
            emptyOutDir: false,
            lib: {
              entry: fileURLToPath(new URL("./src/content/index.ts", import.meta.url)),
              name: "QuiescentContent",
              formats: ["iife"],
              fileName: () => "content.js",
            },
          },
        });
      },
    },
    {
      name: "api-host-permission",
      apply: "build",
      closeBundle() {
        const apiBaseUrl = loadEnv(mode, fileURLToPath(new URL(".", import.meta.url)), "VITE_").VITE_API_BASE_URL;
        if (!apiBaseUrl) return;

        const api = new URL(apiBaseUrl);
        if ((api.protocol !== "http:" && api.protocol !== "https:") ||
          api.pathname !== "/" || api.search || api.hash) {
          throw new Error("VITE_API_BASE_URL must be an HTTP(S) origin");
        }

        const manifestPath = fileURLToPath(new URL("./dist/manifest.json", import.meta.url));
        const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as Record<string, unknown>;
        manifest.host_permissions = [`${api.protocol}//${api.hostname}/*`];
        const web = new URL(loadEnv(mode, fileURLToPath(new URL(".", import.meta.url)), "VITE_").VITE_WEB_BASE_URL || "http://localhost:5173");
        manifest.externally_connectable = { matches: [`${web.protocol}//${web.hostname}/*`] };
        writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
      },
    },
  ],
  test: {
    environment: "jsdom",
  },

  build: {
    rollupOptions: {
      input: {
        popup: fileURLToPath(new URL("./popup.html", import.meta.url)),
        background: fileURLToPath(
          new URL("./src/background/index.ts", import.meta.url),
        ),
      },

      output: {
        entryFileNames: (chunkInfo) => {
          if (chunkInfo.name === "background") {
            return "background.js";
          }

          return "assets/[name]-[hash].js";
        },

        chunkFileNames: "assets/[name]-[hash].js",
        assetFileNames: "assets/[name]-[hash][extname]",
      },
    },
  },
}));
