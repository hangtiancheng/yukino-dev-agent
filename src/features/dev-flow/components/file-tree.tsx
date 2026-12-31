import { ChevronRight, ListCollapse, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslations } from "use-intl";

import CodeIcon, { codeIconName } from "./code-icon";
import { dfGet } from "./provider";

import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import type { FileEntry } from "@/lib/dev-flow/types";

interface TreeProps {
  repoId: string;
  selected?: string;
  onOpen: (path: string) => void;
}

function Directory({ tree, path }: { tree: TreeProps; path: string }) {
  const t = useTranslations("devFlow.code");
  const [entries, setEntries] = useState<FileEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const { repoId } = tree;
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const result = await dfGet<{ entries: FileEntry[] }>(
          `/repos/${repoId}/workspace/files?path=${encodeURIComponent(path)}&recursive=false&limit=1000`,
        );
        if (!cancelled) {
          const collator = new Intl.Collator("en", {
            numeric: true,
            sensitivity: "base",
          });
          setEntries(
            result.entries.toSorted(
              (a, b) =>
                Number(b.type === "dir") - Number(a.type === "dir") ||
                collator.compare(a.path, b.path),
            ),
          );
        }
      } catch {
        if (!cancelled) {
          setFailed(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [path, repoId, retry]);
  if (failed) {
    return (
      <Button
        size="xs"
        variant="ghost"
        className="mx-2 text-muted-foreground"
        onClick={() => {
          setFailed(false);
          setRetry((value) => value + 1);
        }}
      >
        <RefreshCw />
        {t("retryDirectory")}
      </Button>
    );
  }
  if (!entries) {
    return <Spinner className="mx-5 my-2 size-4 text-muted-foreground" />;
  }
  if (!entries.length) {
    return (
      <p className="px-4 py-2 text-xs text-muted-foreground">
        {t("emptyDirectory")}
      </p>
    );
  }
  return (
    <ul
      className={
        path === "."
          ? "p-1.5"
          : "ml-3.5 border-l border-[#ccd0da] pl-1 dark:border-[#45475a]"
      }
    >
      {entries.map((entry) => {
        const folder = entry.type === "dir";
        const open = expanded.has(entry.path);
        const selected = tree.selected === entry.path;
        const name = entry.path.split("/").pop();
        return (
          <li key={entry.path}>
            <Button
              variant="ghost"
              size="row"
              aria-expanded={folder ? open : undefined}
              aria-current={selected ? "true" : undefined}
              className="group flex h-8 scroll-mt-10 items-center gap-2 rounded-md px-1.5 text-[13px] text-[#4c4f69] hover:bg-[#dce0e8] aria-current:bg-[#1e66f5]/10 aria-current:font-medium aria-current:text-[#1e66f5] aria-expanded:bg-transparent aria-expanded:hover:bg-[#dce0e8] dark:text-[#cdd6f4] dark:hover:bg-[#313244] dark:aria-current:bg-[#89b4fa]/15 dark:aria-current:text-[#89b4fa] dark:aria-expanded:bg-transparent dark:aria-expanded:hover:bg-[#313244]"
              title={entry.path}
              onKeyDown={(event) => {
                if (
                  folder &&
                  ((event.key === "ArrowRight" && !open) ||
                    (event.key === "ArrowLeft" && open))
                ) {
                  event.preventDefault();
                  event.currentTarget.click();
                }
              }}
              onClick={() => {
                if (!folder) {
                  tree.onOpen(entry.path);
                  return;
                }
                setExpanded((prev) => {
                  const next = new Set(prev);
                  if (next.has(entry.path)) {
                    next.delete(entry.path);
                  } else {
                    next.add(entry.path);
                  }
                  return next;
                });
              }}
            >
              {folder ? (
                <ChevronRight
                  className={`size-3.5 text-[#6c6f85] transition-transform motion-reduce:transition-none dark:text-[#a6adc8] ${open ? "rotate-90" : ""}`}
                />
              ) : (
                <span className="size-3.5 shrink-0" />
              )}
              <CodeIcon name={codeIconName(entry.path, folder, open)} />
              <span className="min-w-0 flex-1 truncate">{name}</span>
              {!folder && entry.size !== null && (
                <span
                  aria-hidden="true"
                  className="shrink-0 text-[10px] text-muted-foreground tabular-nums group-hover:opacity-100 lg:hidden lg:group-hover:inline lg:group-focus-visible:inline"
                >
                  {entry.size > 1024
                    ? (entry.size / 1024).toFixed(1) + " KB"
                    : `${entry.size} B`}
                </span>
              )}
            </Button>
            {open && <Directory tree={tree} path={entry.path} />}
          </li>
        );
      })}
    </ul>
  );
}

export default function FileTree({
  name,
  ...tree
}: TreeProps & { name: string }) {
  const t = useTranslations("devFlow.code");
  const [version, setVersion] = useState(0);
  return (
    <div
      onKeyDown={(event) => {
        if (event.key !== "ArrowDown" && event.key !== "ArrowUp") {
          return;
        }
        const buttons = Array.from(
          event.currentTarget.querySelectorAll("li > button"),
        );
        const index = buttons.findIndex((button) => button === event.target);
        if (index < 0) {
          return;
        }
        event.preventDefault();
        const next = buttons[index + (event.key === "ArrowDown" ? 1 : -1)];
        if (next instanceof HTMLButtonElement) {
          next.focus();
        }
      }}
    >
      <div className="sticky top-0 z-10 flex h-10 items-center gap-2 border-b border-[#ccd0da] bg-[#e6e9ef] px-3 text-xs font-semibold text-[#4c4f69] dark:border-[#313244] dark:bg-[#181825] dark:text-[#cdd6f4]">
        <CodeIcon name="root" />
        <span className="flex-1 truncate">{name}</span>
        <Button
          size="icon-xs"
          variant="ghost"
          title={t("collapseAll")}
          aria-label={t("collapseAll")}
          onClick={() => {
            setVersion((value) => value + 1);
          }}
        >
          <ListCollapse />
        </Button>
      </div>
      <Directory key={version} tree={tree} path="." />
    </div>
  );
}
