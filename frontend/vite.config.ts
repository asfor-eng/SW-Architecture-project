import react from "@vitejs/plugin-react";
import { defineConfig, Plugin } from "vite";

function healthEndpoint(): Plugin {
  return {
    name: "health-endpoint",
    configureServer(server) {
      server.middlewares.use("/health", (_req, res) => {
        res.statusCode = 200;
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ status: "ok" }));
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use("/health", (_req, res) => {
        res.statusCode = 200;
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ status: "ok" }));
      });
    }
  };
}

export default defineConfig({
  plugins: [react(), healthEndpoint()],
  server: {
    proxy: {
      "/api/v1": {
        target: process.env.GATEWAY_PROXY_TARGET ?? "http://localhost:8080",
        changeOrigin: true
      },
      "/media": {
        target: process.env.GATEWAY_PROXY_TARGET ?? "http://localhost:8080",
        changeOrigin: true
      }
    }
  },
  preview: {
    host: "0.0.0.0",
    port: 4173,
    proxy: {
      "/api/v1": {
        target: process.env.GATEWAY_PROXY_TARGET ?? "http://localhost:8080",
        changeOrigin: true
      },
      "/media": {
        target: process.env.GATEWAY_PROXY_TARGET ?? "http://localhost:8080",
        changeOrigin: true
      }
    }
  }
});
