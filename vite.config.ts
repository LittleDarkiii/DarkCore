/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Vite-Konfiguration für Tauri.
// Port 1420 ist fest, damit Tauri die Entwicklungsansicht immer findet.
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    watch: { ignored: ["**/src-tauri/**"] },
  },
  // Vitest testet nur die App (src/). Website und Cover-Dienst haben eigene Tests (node --test).
  test: { include: ["src/**/*.test.{ts,tsx}"] },
  build: {
    // WebView2 ist ein moderner Chromium – kein Code für alte Browser nötig.
    target: "chrome120",
    sourcemap: false,
  },
});
