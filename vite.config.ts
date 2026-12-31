import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    tanstackStart({
      importProtection: {
        behavior: "error",
        client: {
          files: ["**/*.server.*", "**/src/server/**", "**/generated/**"],
        },
      },
    }),
    nitro(),
    react(),
    tailwindcss(),
  ],
  // Discover the lazy editor up front to avoid a Vite reload on first file open.
  environments: {
    client: {
      optimizeDeps: { entries: ["src/features/dev-flow/components/monaco.ts"] },
    },
  },
  resolve: { tsconfigPaths: true },
  server: {
    host: "127.0.0.1",
    port: 3000,
    strictPort: true,
    watch: {
      ignored: ["**/.cache/**", "**/.output/**", "**/data/workspaces/**"],
    },
  },
});
