import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: ["dist", "dist-server", "coverage", "node_modules", "prettier.config.cjs"]
  },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    files: ["**/*.ts"],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname
      }
    },
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-non-null-assertion": "off",
      "@typescript-eslint/no-magic-numbers": "off"
    }
  },
  {
    files: ["src/sim/**/*.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          "selector": "CallExpression[callee.object.name='Math'][callee.property.name='random']",
          "message": "Simulation must use the seeded deterministic PRNG."
        },
        {
          "selector": "CallExpression[callee.object.name='Date'][callee.property.name='now']",
          "message": "Simulation must not read wall-clock time."
        },
        {
          "selector": "CallExpression[callee.object.name='performance'][callee.property.name='now']",
          "message": "Simulation must not read wall-clock time."
        }
      ]
    }
  }
);
