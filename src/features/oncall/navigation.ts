import { BookOpen, BotMessageSquare, FolderGit2 } from "lucide-react";

export const workspaceLinks = [
  { href: "/", labelKey: "oncall", icon: BotMessageSquare },
  { href: "/dev-flow", labelKey: "devFlow", icon: FolderGit2 },
  { href: "/knowledge", labelKey: "knowledge", icon: BookOpen },
] as const;
