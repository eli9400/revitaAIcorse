import tseslint from "typescript-eslint";
export default [
  {
    ignores: [
      "dist/**",
      "supabase/functions/**",
      ".npm-cache/**",
      "course-content-local/**",
      "test-results/**",
      "playwright-report/**",
    ],
  },
  ...tseslint.configs.recommended,
];
