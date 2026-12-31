const specialFiles = new Map(
  Object.entries({
    ".gitignore": "git",
    ".gitattributes": "git",
    ".gitmodules": "git",
    ".prettierignore": "prettier-ignore",
    ".editorconfig": "editorconfig",
    ".eslintignore": "eslint-ignore",
    ".dockerignore": "docker-ignore",
    "package.json": "package-json",
    "package-lock.json": "npm-lock",
    "pnpm-lock.yaml": "pnpm-lock",
    "pnpm-workspace.yaml": "pnpm",
    "go.mod": "go-mod",
    "go.sum": "go-mod",
    dockerfile: "docker",
    makefile: "makefile",
    codeowners: "codeowners",
  }),
);
const extensions = new Map(
  Object.entries({
    ts: "typescript",
    tsx: "typescript-react",
    mts: "typescript",
    cts: "typescript",
    js: "javascript",
    jsx: "javascript-react",
    mjs: "javascript",
    cjs: "javascript",
    md: "markdown",
    markdown: "markdown",
    mdx: "markdown-mdx",
    jsonc: "json",
    yml: "yaml",
    ini: "config",
    conf: "config",
    scss: "sass",
    htm: "html",
    rs: "rust",
    py: "python",
    rb: "ruby",
    kt: "kotlin",
    h: "c-header",
    hpp: "cpp-header",
    cs: "csharp",
    sh: "bash",
    zsh: "bash",
    bat: "batch",
    ps1: "powershell",
    sql: "database",
    gql: "graphql",
    txt: "text",
    png: "image",
    jpg: "image",
    jpeg: "image",
    gif: "image",
    webp: "image",
    ico: "image",
    woff: "font",
    woff2: "font",
    tf: "terraform",
    ex: "elixir",
    mp3: "audio",
    mp4: "video",
    wasm: "binary",
  }),
);
const nativeIcons = new Set(
  "json yaml toml lock css sass less html vue svelte astro go java php swift scala c cpp graphql prisma xml svg csv pdf log lua bash diff proto nix dart zip".split(
    " ",
  ),
);
const folders = new Set(
  "src docs app assets components api config github git tests scripts public styles images routes views server client lib utils hooks types workflows shared packages locales messages middleware mocks fonts themes database prisma examples vscode plugins core functions content templates layouts".split(
    " ",
  ),
);
const aliases = new Map(
  Object.entries({
    test: "tests",
    __tests__: "tests",
    pages: "views",
    img: "images",
    util: "utils",
    i18n: "locales",
    db: "database",
    configs: "config",
  }),
);

export function codeIconName(
  path: string,
  directory = false,
  expanded = false,
) {
  const name = path.split("/").pop()?.toLowerCase() ?? "";
  if (directory) {
    const key = name.replace(/^\./, "");
    const folder = aliases.get(key) ?? key;
    return (
      (folders.has(folder) ? "folder-" + folder : "folder") +
      (expanded ? "-open" : "")
    );
  }
  const exact = specialFiles.get(name);
  if (exact) {
    return exact;
  }
  if (/^tsconfig[.]/.test(name)) {
    return "typescript-config";
  }
  if (/^jsconfig[.]/.test(name)) {
    return "javascript-config";
  }
  if (name.endsWith(".d.ts")) {
    return "typescript-def";
  }
  if (/\.(test|spec)\.tsx?$/.test(name)) {
    return "typescript-test";
  }
  if (/\.(test|spec)\.jsx?$/.test(name)) {
    return "javascript-test";
  }
  if (/^docker-compose[.]/.test(name)) {
    return "docker-compose";
  }
  const config =
    /^\.?(prettier|eslint)(?:rc|\.|$)/.exec(name) ??
    /^(readme|changelog|license|contributing|security|dockerfile|vite|vitest|playwright|jest|tailwind|next|webpack|postcss)(?:\.|$)/.exec(
      name,
    );
  if (config) {
    return config[1] === "dockerfile" ? "docker" : config[1];
  }
  const ext = name.split(".").pop() ?? "";
  return extensions.get(ext) ?? (nativeIcons.has(ext) ? ext : "file");
}

export default function CodeIcon({ name }: { name: string }) {
  return (
    <svg className="size-4 shrink-0" viewBox="0 0 16 16" aria-hidden="true">
      <use className="dark:hidden" href={`/catppuccin/latte.svg#${name}`} />
      <use
        className="hidden dark:block"
        href={`/catppuccin/mocha.svg#${name}`}
      />
    </svg>
  );
}
