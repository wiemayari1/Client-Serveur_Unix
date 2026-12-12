import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import bridge from "./bridge/plugin.js";

export default defineConfig({ plugins: [react(), bridge()] });
