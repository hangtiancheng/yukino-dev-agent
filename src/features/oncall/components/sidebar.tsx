import { MessageSquare, Plus, Trash2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useTranslations } from "use-intl";

import {
  Sidebar as SidebarPrimitive,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import type { ChatHistory } from "@/features/oncall/hooks/use-chat";

interface SidebarProps {
  histories: ChatHistory[];
  activeId: string;
  onNewChat: () => void;
  onLoad: (id: string) => void;
  onDelete: (id: string) => void;
}

export default function Sidebar({
  histories,
  activeId,
  onNewChat,
  onLoad,
  onDelete,
}: SidebarProps) {
  const t = useTranslations("chat");
  const { setOpenMobile } = useSidebar();

  return (
    <SidebarPrimitive collapsible="offcanvas" className="absolute h-full">
      <SidebarContent className="gap-0 pt-3">
        <SidebarGroup className="px-3 py-1">
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  onClick={() => {
                    onNewChat();
                    setOpenMobile(false);
                  }}
                  className="h-10 rounded-lg border border-border bg-card font-medium text-foreground hover:bg-accent"
                >
                  <Plus />
                  <span>{t("newChat")}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup className="min-h-0 flex-1 px-3 py-3">
          {histories.length > 0 ? (
            <SidebarGroupLabel className="px-3 text-xs text-muted-foreground">
              {t("recent")}
            </SidebarGroupLabel>
          ) : null}
          <SidebarGroupContent>
            <SidebarMenu className="gap-0.5">
              <AnimatePresence initial={false}>
                {histories.map((h) => (
                  <motion.li
                    key={h.id}
                    layout
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{
                      height: { duration: 0.25, ease: [0.23, 1, 0.32, 1] },
                      opacity: { duration: 0.2, ease: "easeOut" },
                    }}
                    className="group/menu-item relative overflow-hidden"
                  >
                    <SidebarMenuButton
                      isActive={h.id === activeId}
                      onClick={() => {
                        onLoad(h.id);
                        setOpenMobile(false);
                      }}
                      tooltip={h.title}
                      className="rounded-lg data-active:bg-primary/12 data-active:font-medium data-active:text-primary"
                    >
                      <MessageSquare />
                      <span>{h.title}</span>
                    </SidebarMenuButton>
                    <SidebarMenuAction
                      showOnHover
                      onClick={() => {
                        onDelete(h.id);
                      }}
                      aria-label={t("delete")}
                      className="hover:text-destructive"
                    >
                      <Trash2 />
                    </SidebarMenuAction>
                  </motion.li>
                ))}
              </AnimatePresence>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
    </SidebarPrimitive>
  );
}
