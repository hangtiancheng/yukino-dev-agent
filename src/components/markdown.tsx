import { code } from "@streamdown/code";
import { Streamdown } from "streamdown";

interface MarkdownProps {
  content: string;
  className?: string;
  streaming?: boolean;
}

export default function Markdown({
  content,
  className,
  streaming = false,
}: MarkdownProps) {
  return (
    <Streamdown
      mode={streaming ? "streaming" : "static"}
      isAnimating={streaming}
      caret="circle"
      plugins={{ code }}
      shikiTheme={["github-light", "github-dark"]}
      className={
        className ??
        "max-w-none text-sm leading-relaxed wrap-break-word text-foreground"
      }
    >
      {content}
    </Streamdown>
  );
}
