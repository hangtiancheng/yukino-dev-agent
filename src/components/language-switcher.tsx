import { useRouter } from "@tanstack/react-router";
import { Languages } from "lucide-react";
import { useLocale, useTranslations } from "use-intl";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { persistLocale } from "@/lib/i18n/client";
import { locales, type Locale } from "@/lib/i18n/config";
import { cn } from "@/lib/utils";

const LOCALE_LABELS: Record<Locale, string> = {
  en: "English",
};

const localeOptions: readonly Locale[] = locales;
const supportsMultipleLocales: boolean = localeOptions.length > 1;

export function LanguageSwitcher({ className }: { className?: string }) {
  const locale = useLocale();
  const t = useTranslations("common");
  const router = useRouter();

  if (!supportsMultipleLocales) {
    return null;
  }

  function handleChange(value: Locale | null) {
    if (value === null) {
      return;
    }
    persistLocale(value);
    void router.invalidate();
  }

  return (
    <Select value={locale} onValueChange={handleChange}>
      <SelectTrigger
        size="sm"
        aria-label={t("switchLanguage")}
        title={t("switchLanguage")}
        className={cn("gap-1.5", className)}
      >
        <Languages className="size-4 text-muted-foreground" />
        <SelectValue>
          {(value: Locale | null) => (
            <span className="sr-only sm:not-sr-only">
              {value !== null ? LOCALE_LABELS[value] : ""}
            </span>
          )}
        </SelectValue>
      </SelectTrigger>
      <SelectContent align="end">
        {localeOptions.map((value) => (
          <SelectItem key={value} value={value}>
            {LOCALE_LABELS[value]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
