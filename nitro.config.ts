import { constants } from "node:fs";
import { cp } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { defineConfig } from "nitro";

const root = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  preset: "node-server",
  serverDir: "./src/server",
  alias: {
    "@": path.join(root, "src"),
    "@generated": path.join(root, "generated"),
  },
  hooks: {
    async compiled({ options }) {
      if (!options.dev) {
        const { serverDir } = options.output;
        const copyOptions = {
          recursive: true,
          mode: constants.COPYFILE_FICLONE,
        };
        await Promise.all([
          cp(
            path.join(root, "generated", "codegraph-runtime"),
            path.join(serverDir, "codegraph-runtime"),
            copyOptions,
          ),
          cp(
            path.join(root, "data", "dev-flow-skills"),
            path.join(serverDir, "dev-flow-skills"),
            copyOptions,
          ),
        ]);
      }
    },
  },
});
