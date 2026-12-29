import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals, ...nextTypescript,
  { rules: { "@typescript-eslint/no-unused-vars": ["error", { varsIgnorePattern: "^_", argsIgnorePattern: "^_" }] } },
  globalIgnores([".next/**", "next-env.d.ts", "src/generated/**", "services/**", ".github/modernize/**", ".trunk/**"]),
]);
