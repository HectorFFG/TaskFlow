import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

const proxy = { "/api": process.env.TASKFLOW_API_URL || "http://127.0.0.1:3000" };
const cabeceras = {
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
};
const politica = [
  "default-src 'self'", "script-src 'self'", "style-src 'self'", "font-src 'self'",
  "img-src 'self' data: blob:", "connect-src 'self'", "object-src 'none'",
  "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
].join("; ");

export default defineConfig({
  server: { host: "127.0.0.1", port: 5173, strictPort: true, proxy, headers: cabeceras,
    fs: { allow: [fileURLToPath(new URL(".", import.meta.url))] } },
  preview: { host: "127.0.0.1", port: 4173, strictPort: true, proxy,
    headers: { ...cabeceras, "Content-Security-Policy": politica } },
});
