import type { Config } from "prettier";
import type { PluginOptions } from "prettier-plugin-tailwindcss";

const prettierConfig: Config & PluginOptions = {
  tailwindStylesheet: "./src/styles/app.css",
  plugins: ["prettier-plugin-tailwindcss"],
};

export default prettierConfig;
