/// <reference types="vite/client" />
import "monaco-editor/esm/vs/editor/contrib/find/browser/findController.js";
import "monaco-editor/esm/vs/editor/contrib/folding/browser/folding.js";
import "monaco-editor/esm/vs/editor/contrib/bracketMatching/browser/bracketMatching.js";
import "monaco-editor/esm/vs/editor/contrib/clipboard/browser/clipboard.js";
import "monaco-editor/esm/vs/editor/contrib/contextmenu/browser/contextmenu.js";
import "monaco-editor/esm/vs/language/json/monaco.contribution.js";
import { editor, Uri } from "monaco-editor/esm/vs/editor/editor.api.js";
import EditorWorker from "monaco-editor/esm/vs/editor/editor.worker.js?worker";
import JsonWorker from "monaco-editor/esm/vs/language/json/json.worker.js?worker";
import "monaco-editor/esm/vs/basic-languages/typescript/typescript.contribution.js";
import "monaco-editor/esm/vs/basic-languages/javascript/javascript.contribution.js";
import "monaco-editor/esm/vs/basic-languages/python/python.contribution.js";
import "monaco-editor/esm/vs/basic-languages/go/go.contribution.js";
import "monaco-editor/esm/vs/basic-languages/rust/rust.contribution.js";
import "monaco-editor/esm/vs/basic-languages/java/java.contribution.js";
import "monaco-editor/esm/vs/basic-languages/kotlin/kotlin.contribution.js";
import "monaco-editor/esm/vs/basic-languages/swift/swift.contribution.js";
import "monaco-editor/esm/vs/basic-languages/cpp/cpp.contribution.js";
import "monaco-editor/esm/vs/basic-languages/csharp/csharp.contribution.js";
import "monaco-editor/esm/vs/basic-languages/php/php.contribution.js";
import "monaco-editor/esm/vs/basic-languages/ruby/ruby.contribution.js";
import "monaco-editor/esm/vs/basic-languages/html/html.contribution.js";
import "monaco-editor/esm/vs/basic-languages/css/css.contribution.js";
import "monaco-editor/esm/vs/basic-languages/scss/scss.contribution.js";
import "monaco-editor/esm/vs/basic-languages/yaml/yaml.contribution.js";
import "monaco-editor/esm/vs/basic-languages/markdown/markdown.contribution.js";
import "monaco-editor/esm/vs/basic-languages/sql/sql.contribution.js";
import "monaco-editor/esm/vs/basic-languages/shell/shell.contribution.js";
import "monaco-editor/esm/vs/basic-languages/dockerfile/dockerfile.contribution.js";
import "monaco-editor/esm/vs/basic-languages/xml/xml.contribution.js";
import "monaco-editor/esm/vs/basic-languages/lua/lua.contribution.js";
import "monaco-editor/esm/vs/basic-languages/graphql/graphql.contribution.js";
import "monaco-editor/esm/vs/basic-languages/ini/ini.contribution.js";

// Load only tokenizers for source files. No remote assets or type-checking services.
globalThis.MonacoEnvironment = {
  getWorker: (_, label) =>
    label === "json" ? new JsonWorker() : new EditorWorker(),
};

// Catppuccin Latte and Mocha, mapped to Monaco's Monarch token classes.
for (const dark of [false, true]) {
  const color = (latte: string, mocha: string) => (dark ? mocha : latte);
  const base = color("#eff1f5", "#1e1e2e");
  const text = color("#4c4f69", "#cdd6f4");
  const blue = color("#1e66f5", "#89b4fa");
  const surface = color("#ccd0da", "#313244");
  const overlay = color("#7c7f93", "#9399b2");
  const peach = color("fe640b", "fab387");
  const mauve = color("8839ef", "cba6f7");
  const teal = color("179299", "94e2d5");
  editor.defineTheme(dark ? "catppuccin-mocha" : "catppuccin-latte", {
    base: dark ? "vs-dark" : "vs",
    inherit: true,
    rules: [
      { token: "", foreground: text.slice(1), background: base.slice(1) },
      { token: "keyword", foreground: mauve },
      { token: "type", foreground: color("df8e1d", "f9e2af") },
      { token: "string", foreground: color("40a02b", "a6e3a1") },
      { token: "string.escape", foreground: color("ea76cb", "f5c2e7") },
      { token: "string.key", foreground: blue.slice(1) },
      {
        token: "comment",
        foreground: color("6c6f85", "9399b2"),
        fontStyle: "italic",
      },
      { token: "number", foreground: peach },
      { token: "constant", foreground: peach },
      { token: "tag", foreground: color("d20f39", "f38ba8") },
      { token: "attribute.name", foreground: blue.slice(1) },
      { token: "attribute.value", foreground: color("40a02b", "a6e3a1") },
      { token: "delimiter", foreground: color("5c5f77", "bac2de") },
      { token: "operator", foreground: teal },
      { token: "regexp", foreground: teal },
    ],
    colors: {
      "editor.background": base,
      "editor.foreground": text,
      "editorLineNumber.foreground": overlay,
      "editorLineNumber.activeForeground": blue,
      "editorCursor.foreground": blue,
      "editor.lineHighlightBackground": surface + "99",
      "editor.lineHighlightBorder": "#00000000",
      "editor.selectionBackground": blue + "40",
      "editorIndentGuide.background1": surface,
      "editorIndentGuide.activeBackground1": overlay,
      "editorWidget.background": color("#e6e9ef", "#181825"),
      "editorWidget.border": surface,
      "input.background": base,
      "input.foreground": text,
      focusBorder: blue,
      "editor.findMatchBackground": color("#df8e1d66", "#f9e2af66"),
      "editor.findMatchHighlightBackground": blue + "33",
    },
  });
}
export { editor, Uri };
