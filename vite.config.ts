import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src/web", import.meta.url)),
      "@shared": fileURLToPath(new URL("./src/shared", import.meta.url)),
    },
  },
  server: {
    port: 5180,
    strictPort: true,
    watch: { ignored: ["**/.data/**", "**/dist/**", "**/.git/**"] },
    proxy: {
      "/api": { target: "http://127.0.0.1:4310", changeOrigin: false },
      "/auth": { target: "http://127.0.0.1:4310", changeOrigin: false },
    },
  },
  build: { outDir: "dist/web", emptyOutDir: true, sourcemap: false },
});
