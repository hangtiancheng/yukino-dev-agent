import { Link, useLocation, type LinkOptions } from "@tanstack/react-router";
import {
  Activity,
  BookOpen,
  CircleDot,
  ClipboardCheck,
  Code2,
  FileText,
  FolderGit2,
  GitBranch,
  Boxes,
  LayoutDashboard,
  MessageSquareText,
  Network,
  Share2,
  Workflow,
  GitPullRequest,
  ThumbsUp,
} from "lucide-react";
import { useTranslations, type Messages } from "use-intl";

import { useDevFlow } from "./provider";

import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { WorkspaceShell } from "@/components/workspace-header";

type DevFlowNavKey = keyof Messages["devFlow"]["nav"];

const NAV_GROUPS: {
  labelKey?: DevFlowNavKey;
  items: {
    href: NonNullable<LinkOptions["to"]>;
    labelKey: DevFlowNavKey;
    icon: typeof Activity;
  }[];
}[] = [
  {
    items: [
      { href: "/dev-flow", labelKey: "dashboard", icon: LayoutDashboard },
    ],
  },
  {
    labelKey: "delivery",
    items: [
      { href: "/dev-flow/issues", labelKey: "issues", icon: CircleDot },
      {
        href: "/dev-flow/pulls",
        labelKey: "pullRequests",
        icon: GitPullRequest,
      },
      { href: "/dev-flow/ci", labelKey: "ci", icon: Activity },
    ],
  },
  {
    labelKey: "intelligence",
    items: [
      { href: "/dev-flow/knowledge", labelKey: "knowledge", icon: BookOpen },
      { href: "/dev-flow/code", labelKey: "code", icon: Code2 },
      { href: "/dev-flow/code-graph", labelKey: "codeGraph", icon: Network },
      { href: "/dev-flow/graph", labelKey: "graph", icon: Share2 },
      {
        href: "/dev-flow/chat",
        labelKey: "agentChat",
        icon: MessageSquareText,
      },
      { href: "/dev-flow/reports", labelKey: "reports", icon: FileText },
      { href: "/dev-flow/feedback", labelKey: "feedback", icon: ThumbsUp },
    ],
  },
  {
    labelKey: "operations",
    items: [
      { href: "/dev-flow/drafts", labelKey: "drafts", icon: ClipboardCheck },
      {
        href: "/dev-flow/workflow-runs",
        labelKey: "workflowRuns",
        icon: Workflow,
      },
      { href: "/dev-flow/workspaces", labelKey: "workspaces", icon: Boxes },
      { href: "/dev-flow/repos", labelKey: "repos", icon: FolderGit2 },
    ],
  },
];

function RepoPicker() {
  const { repos, reposLoading, repoId, setRepoId } = useDevFlow();
  const t = useTranslations("devFlow");
  if (reposLoading) {
    return <Skeleton className="h-8 w-24 sm:w-48 lg:w-60" />;
  }
  if (repos.length === 0) {
    return (
      <Button
        variant="outline"
        size="sm"
        render={<Link to="/dev-flow/repos" />}
      >
        <GitBranch className="size-3.5" />
        {t("connectRepo")}
      </Button>
    );
  }
  return (
    <Select
      value={repoId || undefined}
      onValueChange={(value) => {
        if (value) {
          setRepoId(value);
        }
      }}
    >
      <SelectTrigger
        className="h-8 w-[clamp(7rem,40vw,14rem)] min-w-0 gap-1 bg-muted/50 px-2 text-xs sm:w-48 sm:text-sm lg:w-60"
        aria-label={t("selectRepo")}
      >
        <GitBranch className="size-3.5 text-muted-foreground" />
        <SelectValue className="min-w-0" placeholder={t("selectRepo")}>
          {(value: string | null) => {
            const repo = repos.find((r) => r.id === value);
            return repo ? (
              <span className="truncate">
                <span className="hidden sm:inline">{repo.owner}/</span>
                {repo.name}
              </span>
            ) : (
              t("selectRepo")
            );
          }}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {repos.map((repo) => (
          <SelectItem key={repo.id} value={repo.id}>
            {repo.fullName}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function Navigation() {
  const pathname = useLocation({ select: (location) => location.pathname });
  const t = useTranslations("devFlow");
  const { setOpenMobile } = useSidebar();

  return NAV_GROUPS.map((group) => (
    <SidebarGroup key={group.items[0].href} className="px-2.5 py-1">
      {group.labelKey ? (
        <SidebarGroupLabel className="h-7 px-3 text-[11px] font-semibold tracking-wider uppercase">
          {t(`nav.${group.labelKey}`)}
        </SidebarGroupLabel>
      ) : null}
      <SidebarGroupContent>
        <SidebarMenu className="gap-0.5">
          {group.items.map((item) => {
            const active = pathname === item.href;
            return (
              <SidebarMenuItem key={item.href}>
                <SidebarMenuButton
                  isActive={active}
                  aria-current={active ? "page" : undefined}
                  onClick={() => {
                    setOpenMobile(false);
                  }}
                  render={<Link to={item.href} />}
                  className="h-10 gap-2.5 rounded-lg px-3 text-sidebar-foreground/90 md:h-8 data-active:bg-primary/10 data-active:font-semibold data-active:text-accent-foreground"
                >
                  <item.icon className="size-4" strokeWidth={1.75} />
                  <span>{t(`nav.${item.labelKey}`)}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            );
          })}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  ));
}

export default function DevFlowShell({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <WorkspaceShell
      actions={<RepoPicker />}
      sidebar={
        <Sidebar collapsible="offcanvas" className="absolute h-full">
          <SidebarContent className="gap-1 py-2">
            <Navigation />
          </SidebarContent>
        </Sidebar>
      }
    >
      <div className="min-h-0 min-w-0 flex-1 overflow-y-auto wrap-anywhere">
        {children}
      </div>
    </WorkspaceShell>
  );
}
