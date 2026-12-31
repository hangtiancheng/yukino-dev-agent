import { readFileSync, writeFileSync } from "node:fs";

import { apiRoutes } from "./routes";

const markdown = [
  "# HTTP routes",
  "",
  "Generated from the Nitro route declarations by `pnpm docs:generate`. Bracketed names mark one URL-encoded path segment. Each route supports OPTIONS, and GET also supports HEAD.",
  "",
  "JSON responses use `{message, data}`. See the [operations guide](operations.md) for authorization, limits and streaming formats. Follow the method links for the exact validation and response code.",
  "",
  ...apiRoutes.map(
    ({ route, methods }) =>
      "- `" +
      route +
      "` — [" +
      methods.join(", ") +
      "](../src/server" +
      route.replaceAll("[", "%5B").replaceAll("]", "%5D") +
      ".ts)",
  ),
  "",
].join("\n");
const file = "docs/api.md";
if (process.argv.includes("--check")) {
  if (readFileSync(file, "utf8") !== markdown) {
    throw new Error("Run pnpm docs:generate to update " + file);
  }
} else {
  writeFileSync(file, markdown);
}
