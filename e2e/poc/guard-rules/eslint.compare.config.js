
import tseslint from "typescript-eslint"
import eslintReact from "@eslint-react/eslint-plugin"
import effect from "eslint-plugin-react-you-might-not-need-an-effect"
const erRules = Object.fromEntries(Object.entries(eslintReact.configs["strict"].rules ?? {}).map(([k]) => [k, "warn"]))
const efRules = Object.fromEntries(Object.keys(effect.rules).map((k) => ["react-you-might-not-need-an-effect/" + k, "warn"]))
export default [
  { ignores: ["**/*.test.ts", "**/*.test.tsx", "**/testing/**"] },
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: { parser: tseslint.parser, parserOptions: { ecmaFeatures: { jsx: true } } },
    linterOptions: { reportUnusedDisableDirectives: "off" },
    plugins: { ...eslintReact.configs["strict"].plugins, "react-you-might-not-need-an-effect": effect },
    settings: eslintReact.configs["strict"].settings ?? {},
    rules: { ...erRules, ...efRules },
  },
]
