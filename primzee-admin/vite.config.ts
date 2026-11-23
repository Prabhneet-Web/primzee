import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The API's CORS allowlist expects the admin on :5173 locally.
export default defineConfig({
  plugins: [react()],
  // The website's built-in copy is the default the Website text editor shows (read from the web project).
  server: { port: 5173, strictPort: true, fs: { allow: [".", "../primzee-web/src/app/[lang]/dictionaries"] } },
});
