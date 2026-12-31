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

export function failRaw(
  status: number,
  message: string,
  publicKey?: ApiDevFlowKey,
): Response {
  if (status >= 500) {
    console.error("[dev-flow]", status, message);
    return Response.json(
      {
        message: publicKey
          ? getTranslations("api.devFlow")(publicKey)
          : getTranslations("api.oncall")("internalError"),
        data: null,
      },
      { status },
    );
  }
  return Response.json({ message, data: null }, { status });
}

export function errorMessage(e: unknown): string {
  if (e instanceof Error) {
    return e.message;
  }
  return String(e);
}
