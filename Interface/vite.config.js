import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import bridge from "./bridge/plugin.js";

// `npm run dev` lance aussi le pont vers les serveurs C du projet (compilés et démarrés automatiquement).
export default defineConfig({ plugins: [react(), bridge()] });
