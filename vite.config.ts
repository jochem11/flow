import { defineConfig } from "vite";
import solid from "vite-plugin-solid";
// @ts-expect-error type error without @types/node package
import process from "node:process";
const host = process.env.TAURI_DEV_HOST;

// https://vite.dev/config/
export default defineConfig(() => ({
  plugins: [solid()],

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  //
  // 1. prevent Vite from obscuring rust errors
  clearScreen: false,
  // 2. tauri expects a fixed port, fail if that port is not available
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      // 3. tell Vite to ignore watching `src-tauri`
      ignored: ["**/src-tauri/**"],
    },
    // 4. the web version talks to the Flow server on its own origin, as when the
    //    server serves the build (`cd server && cargo run`, on port 8080 by default)
    proxy: {
      // 127.0.0.1, not localhost: Node tries ::1 first, and something else may listen
      // there on 8080 (a PHP dev server does), while Docker listens on every address
      "/api": { target: process.env.FLOW_SERVER ?? "http://127.0.0.1:8080", changeOrigin: false, ws: true },
    },
  },
}));
