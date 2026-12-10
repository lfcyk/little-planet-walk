import { defineConfig } from "vite";

// Relative asset paths so the build works from a sub-path
// (GitHub Pages serves it at /little-planet-walk/).
export default defineConfig({
  base: "./",
});
