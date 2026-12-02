import type { Messages } from "use-intl";

import { getTranslations } from "@/server/http/i18n";

export type ApiDevFlowKey = keyof Messages["api"]["devFlow"];

export function ok(data: unknown, status = 200): Response {
  return Response.json({ message: "OK", data }, { status });
}

export function fail(
  status: number,
  key: ApiDevFlowKey,
  args?: Record<string, string | number>,
): Response {
  const t = getTranslations("api.devFlow");
  return failRaw(status, args ? t(key, args) : t(key));
}

export function failRaw(status: number, message: string): Response {
  return Response.json({ message, data: null }, { status });
}

export function errorMessage(e: unknown): string {
  if (e instanceof Error) {
    return e.message;
  }
  return String(e);
}
