import {
  createRootRoute,
  HeadContent,
  Outlet,
  Scripts,
} from "@tanstack/react-router";
import type { ReactNode } from "react";
import { IntlProvider } from "use-intl";

import { SentryProvider } from "@/components/sentry-provider";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/toast";
import { DevFlowTaskProvider } from "@/features/dev-flow/components/task-provider";
import { OnCallChatProvider } from "@/features/oncall/components/chat-provider";
import { defaultLocale } from "@/lib/i18n/config";
import { formats } from "@/lib/i18n/formats";
import { catalogs } from "@/lib/i18n/messages";
import { getRequestI18n } from "@/lib/i18n/request-i18n";
import { THEME_SCRIPT } from "@/lib/theme";
import stylesheet from "@/styles/app.css?url";

export const Route = createRootRoute({
  loader: () => getRequestI18n(),
  head: ({ loaderData, matches }) => {
    const { meta } = catalogs[loaderData?.locale ?? defaultLocale];
    const isDevFlow = matches.some(({ pathname }) => pathname === "/dev-flow");
    return {
      meta: [
        { charSet: "utf-8" },
        { name: "viewport", content: "width=device-width, initial-scale=1" },
        { title: isDevFlow ? meta.devFlowTitle : meta.title },
        {
          name: "description",
          content: isDevFlow ? meta.devFlowDescription : meta.description,
        },
      ],
      links: [
        { rel: "stylesheet", href: stylesheet },
        {
          rel: "icon",
          href: "/h-mark.svg",
          type: "image/svg+xml",
          media: "(prefers-color-scheme: light)",
        },
        {
          rel: "icon",
          href: "/h-icon.svg",
          type: "image/svg+xml",
          media: "(prefers-color-scheme: dark)",
        },
        {
          rel: "icon",
          href: "/h-mark.png",
          type: "image/png",
          sizes: "1024x1024",
          media: "(prefers-color-scheme: light)",
        },
        {
          rel: "icon",
          href: "/h-icon.png",
          type: "image/png",
          sizes: "1024x1024",
          media: "(prefers-color-scheme: dark)",
        },
        {
          rel: "apple-touch-icon",
          href: "/apple-touch-icon-180x180.png",
          sizes: "180x180",
        },
      ],
      scripts: [{ src: "/theme-icon.js" }],
    };
  },
  component: RootLayout,
  shellComponent: RootDocument,
});

function RootLayout() {
  return (
    <OnCallChatProvider>
      <DevFlowTaskProvider>
        <Outlet />
      </DevFlowTaskProvider>
    </OnCallChatProvider>
  );
}

function RootDocument({ children }: { children: ReactNode }) {
  const i18n = Route.useLoaderData();
  const locale = i18n?.locale ?? defaultLocale;
  const timeZone = i18n?.timeZone ?? "UTC";
  return (
    <html
      lang={locale}
      className="h-full font-sans antialiased"
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        <HeadContent />
      </head>
      <body className="flex min-h-full flex-col">
        <IntlProvider
          locale={locale}
          timeZone={timeZone}
          messages={catalogs[locale]}
          formats={formats}
        >
          <ThemeProvider>
            <SentryProvider>
              {children}
              <Toaster />
            </SentryProvider>
          </ThemeProvider>
        </IntlProvider>
        <Scripts />
      </body>
    </html>
  );
}
