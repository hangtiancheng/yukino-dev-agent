import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";

const suites = readdirSync("tests")
  .filter((file) => file.endsWith(".smoke.ts"))
  .sort();
const external = new Set([
  "runtime.smoke.ts",
  "mobile.smoke.ts",
  "nitro-startup.smoke.ts",
  "milvus.smoke.ts",
]);
const names = process.argv.slice(2);
const selected = names.length
  ? names.map((name) => name + ".smoke.ts")
  : suites.filter((file) => !external.has(file));
const env = { ...process.env };
if (!names.length) {
  for (const name of Object.keys(env)) {
    if (/_SMOKE_(PG|LIVE)$/.test(name)) {
      env[name] = "0";
    }
  }
  env.DOTENV_CONFIG_PATH = ".env.test";
}
const failed: string[] = [];
for (const file of selected) {
  if (!suites.includes(file)) {
    throw new Error("Unknown suite: " + file);
  }
  console.log("\n▶ " + file);
  const result = spawnSync(
    process.execPath,
    ["--import", "tsx", "tests/" + file],
    { env, stdio: "inherit", timeout: 180000 },
  );
  if (result.status !== 0) {
    console.error(file, result.error ?? result.signal ?? result.status);
    failed.push(file);
  }
}
console.log(
  `${selected.length - failed.length}/${selected.length} suites passed`,
);
if (failed.length) {
  console.error("Failed suites:", failed.join(", "));
  process.exitCode = 1;
}
