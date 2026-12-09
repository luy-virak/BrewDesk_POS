import { createLogger, defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const customLogger = createLogger();
const originalError = customLogger.error.bind(customLogger);
customLogger.error = (msg, options) => {
  // Ignore benign client-disconnect resets when browsers navigate away or sleep on /ws
  if (
    typeof msg === "string" &&
    msg.includes("ws proxy") &&
    (msg.includes("ECONNRESET") ||
      msg.includes("ECONNABORTED") ||
      msg.includes("EPIPE") ||
      msg.includes("socket hang up"))
  ) {
    return;
  }
  originalError(msg, options);
};

export default defineConfig({
  customLogger,
  plugins: [react()],
  server: {
    host: "0.0.0.0",
    port: 5173,
    allowedHosts: true,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8000",
        changeOrigin: true,
      },
      "/uploads": {
        target: "http://127.0.0.1:8000",
        changeOrigin: true,
      },
      "/ws": {
        target: "http://127.0.0.1:8000",
        changeOrigin: true,
        ws: true,
      },
    },
  },
});
