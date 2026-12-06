import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  base: "/notedpak/",
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  worker: { format: "es" },
  // workers import it; pre-bundle up front so the first worker load does not reload the page
  optimizeDeps: { include: ["@huggingface/transformers"] },
});
