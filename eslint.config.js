import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";
import { defineConfig, globalIgnores } from "eslint/config";

export default defineConfig([
  globalIgnores(["dist", "public/mockServiceWorker.js"]),
  {
    files: ["**/*.{ts,tsx}"],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
    },
  },
  {
    // TASK-047/048: controls come from src/components/ui; raw controls are an error.
    files: ["src/**/*.tsx"],
    ignores: ["src/components/**", "src/test/**", "src/**/*.test.tsx"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "JSXOpeningElement[name.name='button']",
          message:
            "Use Button / IconButton from components/ui instead of a raw <button>.",
        },
        {
          selector:
            "JSXOpeningElement[name.name='input']:not(:has(JSXAttribute[name.name='type'][value.value=/^(checkbox|radio|hidden|file)$/]))",
          message:
            "Use Input / SearchInput / MoneyInput from components/ui instead of a raw <input>.",
        },
        {
          selector: "JSXOpeningElement[name.name='select']",
          message: "Use Select from components/ui instead of a raw <select>.",
        },
        {
          selector: "JSXOpeningElement[name.name='textarea']",
          message:
            "Use Textarea from components/ui instead of a raw <textarea>.",
        },
      ],
    },
  },
]);
