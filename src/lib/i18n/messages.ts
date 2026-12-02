import type { Locale } from "./config";

import en from "@/messages/en.json";
import zhCN from "@/messages/zh-CN.json";

export const catalogs: Record<Locale, typeof en> = {
  en,
  "zh-CN": zhCN,
};
