import path from "node:path";

// Nitro starts the production server with Node's application entry point.
export function runtimeAsset(bundled: string, source: string): string {
  return process.env.NODE_ENV === "production" && process.argv[1]
    ? path.resolve(path.dirname(process.argv[1]), bundled)
    : path.resolve(source);
}
