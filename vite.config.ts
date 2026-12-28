import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  // inlined data: URLs would be blocked by the manifest CSP
  build: {
    assetsInlineLimit: 0,
    rolldownOptions: {
      input: { popup: "index.html", background: "src/background.ts" },
      // the manifest needs a fixed name for the service worker
      output: { entryFileNames: ({ name }) => (name === "background" ? "[name].js" : "assets/[name]-[hash].js") },
    },
  },
  plugins: [tailwindcss()],
});
