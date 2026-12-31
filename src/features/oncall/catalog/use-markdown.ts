import { useMarkdownRenderer } from "@a2ui/react/v0_9";
import { useEffect, useState } from "react";

export function useMarkdown(text: string) {
  const renderer = useMarkdownRenderer();
  const [rendered, setRendered] = useState<{
    text: string;
    renderer: typeof renderer;
    html: string;
  } | null>(null);

  useEffect(() => {
    if (!renderer) {
      return;
    }

    let active = true;
    renderer(text)
      .then((result) => {
        if (active) {
          setRendered({ text, renderer, html: result });
        }
      })
      .catch((err: unknown) => {
        console.error("[useMarkdown] render failed:", err);
      });

    return () => {
      active = false;
    };
  }, [text, renderer]);

  return rendered?.text === text && rendered.renderer === renderer
    ? rendered.html
    : null;
}
