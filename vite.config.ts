import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Workers AI has no local version. `npm run dev:ai` calls the real one and needs `wrangler login`.
export default defineConfig({
  plugins: [react(), tailwindcss(), cloudflare({ remoteBindings: process.env.USE_REMOTE_AI === "1" })],
});
