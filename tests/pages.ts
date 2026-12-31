import { readdirSync } from "node:fs";

export const baseUrl = (process.env.APP_URL ?? "http://127.0.0.1:3000").replace(
  /\/+$/,
  "",
);

export const pages = [
  "/",
  "/knowledge",
  "/dev-flow",
  ...readdirSync("src/routes/dev-flow")
    .filter(
      (file) =>
        file.endsWith(".tsx") && file !== "index.tsx" && file !== "route.tsx",
    )
    .sort()
    .map((file) => `/dev-flow/${file.slice(0, -4)}`),
];
