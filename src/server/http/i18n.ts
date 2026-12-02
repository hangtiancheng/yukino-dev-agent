import { AsyncLocalStorage } from "node:async_hooks";

import {
  createTranslator,
  type Messages,
  type NamespaceKeys,
  type NestedKeyOf,
} from "use-intl/core";

import { defaultLocale, type Locale } from "@/lib/i18n/config";
import { formats } from "@/lib/i18n/formats";
import { catalogs } from "@/lib/i18n/messages";

export const requestLocale = new AsyncLocalStorage<Locale>();

export function getTranslations<
  Namespace extends NamespaceKeys<Messages, NestedKeyOf<Messages>>,
>(namespace: Namespace) {
  const locale = requestLocale.getStore() ?? defaultLocale;
  return createTranslator({
    locale,
    messages: catalogs[locale],
    formats,
    namespace,
  });
}
