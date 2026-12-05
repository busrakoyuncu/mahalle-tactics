import js from "@eslint/js";
import prettier from "eslint-config-prettier";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist", "release", "node_modules", "public", "art"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      // The DOM lookups in this game are for elements its own HUD always builds.
      "@typescript-eslint/no-non-null-assertion": "off",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      "prefer-const": ["error", { destructuring: "all" }],
    },
  },
  {
    // The game itself: browser code. Errors may be reported, nothing else is logged.
    files: ["src/**/*.ts", "tools/viewer/**/*.ts"],
    languageOptions: { globals: globals.browser },
    rules: { "no-console": ["error", { allow: ["warn", "error"] }] },
  },
  {
    // Command-line tools and tests run in Node and print their results.
    files: ["tools/**/*.ts", "tests/**/*.ts", "*.config.{js,ts}"],
    ignores: ["tools/viewer/**"],
    languageOptions: { globals: globals.node },
  },
  prettier,
);
