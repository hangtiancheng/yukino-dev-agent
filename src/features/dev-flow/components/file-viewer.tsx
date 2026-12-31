import {
  ArrowLeft,
  Copy,
  LockKeyhole,
  Search,
  WrapText,
  X,
} from "lucide-react";
import type { editor } from "monaco-editor/esm/vs/editor/editor.api.js";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "use-intl";

import CodeIcon, { codeIconName } from "./code-icon";

import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import type { FileContent } from "@/lib/dev-flow/types";
import { notify } from "@/lib/notify";

export default function FileViewer({
  file,
  line,
  onClose,
}: {
  file: FileContent;
  line?: number;
  onClose: () => void;
}) {
  const t = useTranslations("devFlow.code");
  const host = useRef<HTMLDivElement>(null);
  const instance = useRef<editor.IStandaloneCodeEditor | null>(null);
  const [wrapped, setWrapped] = useState(false);
  const [state, setState] = useState<"loading" | "ready" | "fallback">(
    "loading",
  );

  useEffect(() => {
    const container = host.current;
    // Keep Monaco and its workers out of the server bundle.
    if (import.meta.env.SSR || !container) {
      return;
    }
    let cancelled = false;
    let cleanup: (() => void) | undefined;
    void import("./monaco")
      .then(({ editor, Uri }) => {
        if (cancelled) {
          return;
        }
        const model = editor.createModel(
          file.content,
          undefined,
          Uri.from({ scheme: "inmemory", path: "/" + file.path }),
        );
        const theme = () =>
          document.documentElement.classList.contains("dark")
            ? "catppuccin-mocha"
            : "catppuccin-latte";
        const view = editor.create(container, {
          model,
          theme: theme(),
          ariaLabel: file.path,
          readOnly: true,
          domReadOnly: true,
          automaticLayout: true,
          minimap: { enabled: false },
          scrollBeyondLastLine: false,
          links: false,
          occurrencesHighlight: "off",
          tabSize: 2,
          fontSize: 13,
          lineHeight: 21,
          fontFamily: "ui-monospace, Menlo, Consolas, monospace",
          lineNumbersMinChars: 4,
          padding: { top: 12, bottom: 12 },
          overviewRulerBorder: false,
          scrollbar: {
            verticalScrollbarSize: 9,
            horizontalScrollbarSize: 9,
            alwaysConsumeMouseWheel: false,
          },
          stickyScroll: { enabled: false },
          renderLineHighlight: "all",
          renderLineHighlightOnlyWhenFocus: !line,
        });
        instance.current = view;
        if (line) {
          view.setPosition({ lineNumber: line, column: 1 });
          view.revealLineInCenter(line);
        }
        const observer = new MutationObserver(() => {
          editor.setTheme(theme());
        });
        observer.observe(document.documentElement, {
          attributes: true,
          attributeFilter: ["class"],
        });
        cleanup = () => {
          observer.disconnect();
          instance.current = null;
          view.dispose();
          model.dispose();
        };
        setState("ready");
      })
      .catch(() => {
        if (!cancelled) {
          setState("fallback");
        }
      });
    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [file, line]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(file.content);
      notify.success(t("copied"));
    } catch {
      notify.error(t("copyFailed"));
    }
  };
  return (
    <section
      className="flex h-full min-w-0 flex-col bg-[#eff1f5] text-[#4c4f69] dark:bg-[#1e1e2e] dark:text-[#cdd6f4]"
      aria-label={file.path}
    >
      <div className="flex h-12 shrink-0 items-center gap-1 border-b border-[#ccd0da] px-2 dark:border-[#313244]">
        <Button
          variant="ghost"
          size="icon-sm"
          className="lg:hidden"
          aria-label={t("closeFile")}
          onClick={onClose}
        >
          <ArrowLeft />
        </Button>
        <span className="mx-1">
          <CodeIcon name={codeIconName(file.path)} />
        </span>
        <span
          className="min-w-0 flex-1 truncate text-left font-mono text-xs font-medium [direction:rtl]"
          title={file.path}
        >
          <bdi dir="ltr">{file.path}</bdi>
        </span>
        {state === "ready" && (
          <>
            <Button
              size="icon-sm"
              variant="ghost"
              title={t("find")}
              aria-label={t("find")}
              onClick={() =>
                instance.current?.trigger("toolbar", "actions.find", null)
              }
            >
              <Search />
            </Button>
            <Button
              size="icon-sm"
              variant={wrapped ? "secondary" : "ghost"}
              title={t("wrap")}
              aria-label={t("wrap")}
              aria-pressed={wrapped}
              onClick={() => {
                instance.current?.updateOptions({
                  wordWrap: wrapped ? "off" : "on",
                });
                setWrapped(!wrapped);
              }}
            >
              <WrapText />
            </Button>
          </>
        )}
        <Button
          size="icon-sm"
          variant="ghost"
          title={t("copy")}
          aria-label={t("copy")}
          onClick={() => void copy()}
        >
          <Copy />
        </Button>
        <Button
          size="icon-sm"
          variant="ghost"
          className="hidden lg:inline-flex"
          title={t("closeFile")}
          aria-label={t("closeFile")}
          onClick={onClose}
        >
          <X />
        </Button>
      </div>
      <div className="relative min-h-0 flex-1">
        <div ref={host} className="absolute inset-0 overflow-hidden" />
        {state === "loading" && (
          <div className="absolute inset-0 grid place-items-center">
            <Spinner />
          </div>
        )}
        {state === "fallback" && (
          <pre className="absolute inset-0 overflow-auto bg-card p-4 font-mono text-xs leading-5">
            {file.content}
          </pre>
        )}
      </div>
      <div className="flex h-8 shrink-0 items-center justify-between border-t border-[#ccd0da] bg-[#e6e9ef] px-3 text-xs text-[#6c6f85] dark:border-[#313244] dark:bg-[#181825] dark:text-[#a6adc8]">
        <span className="flex items-center gap-1.5">
          <LockKeyhole className="size-3" />
          {t("readOnly")}
        </span>
        <span className="tabular-nums">
          {t("lineCount", { count: file.totalLines })}
        </span>
      </div>
    </section>
  );
}
