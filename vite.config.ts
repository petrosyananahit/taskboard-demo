import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    cloudflare({
      // Workers AI has no local version. `npm run dev:ai` calls the real one and needs `wrangler login`.
      remoteBindings: process.env.USE_REMOTE_AI === "1",
      // The tests use their own empty database.
      ...(process.env.TEST_STATE && { persistState: { path: process.env.TEST_STATE } }),
    }),
  ],
});
