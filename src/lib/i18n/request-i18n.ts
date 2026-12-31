import { createServerFn } from "@tanstack/react-start";
import { getCookie, getRequestHeader } from "@tanstack/react-start/server";

import { LOCALE_COOKIE } from "./config";
import { resolveLocale } from "./negotiate";

export const getRequestI18n = createServerFn({ method: "GET" }).handler(() => ({
  locale: resolveLocale(
    getCookie(LOCALE_COOKIE),
    getRequestHeader("accept-language"),
  ),
  timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
}));
