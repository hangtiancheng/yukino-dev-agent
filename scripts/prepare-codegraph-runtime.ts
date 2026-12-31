import { constants } from "node:fs";
import {
  chmod,
  cp,
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { z } from "zod/v4";

// The subprocess needs its own runtime dependencies on disk.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const loadPackage = createRequire(path.join(root, "package.json"));
const sdkManifest = loadPackage.resolve("@colbymchenry/codegraph/package.json");
const loadPlatform = createRequire(sdkManifest);
const platformName = `@colbymchenry/codegraph-${process.platform}-${process.arch}`;
const platformRoot = path.dirname(
  loadPlatform.resolve(`${platformName}/package.json`),
);
const sdkRoot = path.dirname(sdkManifest);
const zodRoot = path.dirname(loadPackage.resolve("zod/package.json"));
const targetParent = path.resolve(
  process.argv[2] ?? path.join(root, "generated"),
);
const target = path.join(targetParent, "codegraph-runtime");
await mkdir(targetParent, { recursive: true });
const staging = await mkdtemp(path.join(targetParent, ".codegraph-runtime-"));
const copyOptions = {
  recursive: true,
  dereference: true,
  mode: constants.COPYFILE_FICLONE,
};
try {
  const sdkTarget = path.join(staging, "node_modules/@colbymchenry/codegraph");
  const platformTarget = path.join(staging, "node_modules", platformName);
  const zodTarget = path.join(staging, "node_modules/zod");
  await Promise.all([
    mkdir(sdkTarget, { recursive: true }),
    mkdir(platformTarget, { recursive: true }),
    mkdir(zodTarget, { recursive: true }),
  ]);
  await Promise.all([
    cp(
      path.join(root, "scripts/codegraph-worker.ts"),
      path.join(staging, "codegraph-worker.ts"),
    ),
    cp(sdkManifest, path.join(sdkTarget, "package.json")),
    cp(path.join(sdkRoot, "npm-sdk.js"), path.join(sdkTarget, "npm-sdk.js")),
    cp(
      path.join(platformRoot, "package.json"),
      path.join(platformTarget, "package.json"),
    ),
    cp(
      path.join(platformRoot, "lib"),
      path.join(platformTarget, "lib"),
      copyOptions,
    ),
    cp(
      path.join(zodRoot, "package.json"),
      path.join(zodTarget, "package.json"),
    ),
    cp(path.join(zodRoot, "v4"), path.join(zodTarget, "v4"), copyOptions),
  ]);
  await writeFile(
    path.join(staging, "package.json"),
    JSON.stringify({ private: true, type: "module" }),
  );
  // Verify the copied loader from its new layout, without a user's bundle cache.
  const runtime = createRequire(path.join(staging, "package.json"));
  const sdk: unknown = runtime("@colbymchenry/codegraph");
  const codeGraph =
    typeof sdk === "object" && sdk !== null && "CodeGraph" in sdk
      ? sdk.CodeGraph
      : null;
  if (
    typeof codeGraph !== "function" ||
    !("open" in codeGraph) ||
    typeof codeGraph.open !== "function"
  ) {
    throw new Error("Invalid CodeGraph runtime package");
  }
  const manifest: unknown = JSON.parse(await readFile(sdkManifest, "utf8"));
  const installed = z.object({ version: z.string() }).parse(manifest);
  await rm(target, { recursive: true, force: true });
  await chmod(staging, 0o755);
  await rename(staging, target);
  console.log(
    `Prepared CodeGraph ${installed.version} runtime (${process.platform}-${process.arch}); bundled Node/CLI executables excluded.`,
  );
} finally {
  await rm(staging, { recursive: true, force: true });
}
