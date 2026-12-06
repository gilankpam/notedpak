import { cpSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

// Same-origin copies of what vad-web fetches, so recording works offline. Uses vad-web's own
// nested onnxruntime-web (1.31.1); the top-level copy is a different build.
const vad = "node_modules/@ricky0123/vad-web";
mkdirSync("public/vad", { recursive: true });
for (const f of [`${vad}/dist/vad.worklet.bundle.min.js`, `${vad}/dist/silero_vad_v6.onnx`,
  `${vad}/node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs`,
  `${vad}/node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm`]) {
  cpSync(f, `public/vad/${f.split("/").pop()}`);
}

export default defineConfig({
  base: "/notedpak/",
  plugins: [
    {
      // dev only: Vite rewrites onnxruntime-web's import(url) to url?import, which skips /public serving and 500s
      name: "serve-vad-raw",
      configureServer: (server) =>
        void server.middlewares.use((req, _res, next) => {
          if (req.url.includes("/vad/")) req.url = req.url.replace(/[?&]import$/, "");
          next();
        }),
    },
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      manifest: { name: "notedpak", short_name: "notedpak", theme_color: "#0E0F11", background_color: "#0E0F11", display: "standalone",
        icons: [192, 512].map((n) => ({ src: `icon-${n}.png`, sizes: `${n}x${n}`, type: "image/png" })) },
      workbox: { globPatterns: ["**/*.{js,mjs,css,html,svg,png,woff2,wasm,onnx}"], globIgnores: ["**/ort-wasm-simd-threaded.asyncify-*.wasm"], maximumFileSizeToCacheInBytes: 64 * 1024 * 1024 },
    }),
  ],
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  worker: { format: "es" },
  // workers import it; pre-bundle up front so the first worker load does not reload the page
  optimizeDeps: { include: ["@huggingface/transformers"] },
});
