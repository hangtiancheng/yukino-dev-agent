import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const root = "src/server/api";
export const apiRoutes = readdirSync(root, {
  recursive: true,
  encoding: "utf8",
})
  .filter((file) => file.endsWith(".ts"))
  .sort()
  .map((file) => {
    const source = readFileSync(path.join(root, file), "utf8");
    const route = "/api/" + file.split(path.sep).join("/").slice(0, -3);
    const declaration = /defineApiRoute\(\s*\{([^}]+)\}/.exec(source);
    if (!declaration) {
      throw new Error("Unrecognized API declaration in " + file);
    }
    const methods = declaration[1]
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
    const params = [...route.matchAll(/\[(\w+)\]/g)].map((match) => match[1]);
    const keys = /params:\s*\[([^\]]*)\]/.exec(source)?.[1] ?? "";
    const declared = [...keys.matchAll(/"(\w+)"/g)].map((match) => match[1]);
    if (params.join() !== declared.join()) {
      throw new Error("Route parameter mismatch in " + file);
    }
    return { route, methods };
  });
