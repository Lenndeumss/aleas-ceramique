import { resolve } from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Deux pages : l'accueil (vanilla, léger) et la collection (React + Three.js).
// base "./" → le dossier dist/ fonctionne tel quel sur GitHub Pages ou n'importe quel hébergeur.
export default defineConfig({
  base: "./",
  plugins: [react()],
  server: { port: 5180, open: false },
  build: {
    chunkSizeWarningLimit: 1100, // three.js pèse ~270 Ko gzip, chargé uniquement sur la page collection
    rollupOptions: {
      input: {
        main: resolve(__dirname, "index.html"),
        collection: resolve(__dirname, "collection.html"),
      },
    },
  },
});
