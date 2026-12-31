import { Link } from "@tanstack/react-router";
import {
  BookOpen,
  BotMessageSquare,
  FolderGit2,
  Snowflake,
} from "lucide-react";
import type { ReactNode } from "react";
import { useTranslations } from "use-intl";

import { LanguageSwitcher } from "@/components/language-switcher";
import { ThemeToggle } from "@/components/theme-toggle";
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";

const workspaceLinks = [
  { href: "/", labelKey: "oncall", icon: BotMessageSquare },
  { href: "/dev-flow", labelKey: "devFlow", icon: FolderGit2 },
  { href: "/knowledge", labelKey: "knowledge", icon: BookOpen },
] as const;

export function WorkspaceHeader({
  sidebar = false,
  actions,
}: {
  sidebar?: boolean;
  actions?: ReactNode;
}) {
  const tApp = useTranslations("chat");
  const tn = useTranslations("nav");
  return (
    <header className="sticky top-0 z-20 shrink-0 border-b bg-card">
      <div className="mx-auto flex min-h-12 w-full flex-wrap items-center gap-0.5 px-2 py-1.5 sm:min-h-14 sm:gap-2 sm:px-4">
        {sidebar && <SidebarTrigger className="text-muted-foreground" />}
        <Link
          aria-label={tApp("appName")}
          to="/"
          className="hidden shrink-0 items-center gap-2 rounded-lg pr-2 transition-opacity hover:opacity-80 sm:flex"
        >
          <span className="flex size-8 items-center justify-center rounded-xl bg-accent text-accent-foreground ring-1 ring-primary/15">
            <Snowflake className="size-5" strokeWidth={1.75} />
          </span>
          <span className="hidden text-sm font-semibold tracking-tight text-foreground sm:block">
            {tApp("appName")}
          </span>
        </Link>
        <nav
          aria-label={tn("label")}
          className="flex items-center gap-0.5 sm:border-l sm:pl-3"
        >
          {workspaceLinks.map((link) => (
            <Link
              key={link.href}
              title={tn(link.labelKey)}
              to={link.href}
              activeOptions={{ exact: link.href === "/", includeSearch: false }}
              className="flex items-center gap-1.5 rounded-lg p-2 text-sm transition-colors md:px-2.5"
              activeProps={{
                className: "bg-primary/10 font-medium text-primary",
              }}
              inactiveProps={{
                className:
                  "text-muted-foreground hover:bg-muted hover:text-foreground",
              }}
            >
              <link.icon className="size-4" />
              <span className="sr-only md:not-sr-only">
                {tn(link.labelKey)}
              </span>
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex min-w-0 items-center gap-1 sm:gap-2">
          {actions}
          <ThemeToggle />
          <LanguageSwitcher />
        </div>
      </div>
    </header>
  );
}

export function WorkspaceShell({
  sidebar,
  actions,
  children,
}: {
  sidebar: ReactNode;
  actions: ReactNode;
  children: ReactNode;
}) {
  return (
    <SidebarProvider className="h-dvh min-h-0 flex-col overflow-hidden">
      <WorkspaceHeader sidebar actions={actions} />
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {sidebar}
        <SidebarInset className="min-h-0 min-w-0 flex-1 overflow-hidden">
          {children}
        </SidebarInset>
      </div>
    </SidebarProvider>
  );
}
