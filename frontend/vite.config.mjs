import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The Python server owns /api. Host is left unchanged so its same-origin check passes.
const proxy = { "/api": { target: process.env.MBUNIE_API || "http://127.0.0.1:8765" } };

export default defineConfig({
  plugins: [react()],
  server: { port: 5173, proxy },
  preview: { proxy },
});
