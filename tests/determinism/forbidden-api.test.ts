import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const collectFiles = (dir: string): string[] => {
  const result: string[] = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      result.push(...collectFiles(path));
    } else if (path.endsWith(".ts")) {
      result.push(path);
    }
  }
  return result;
};

describe("simulation determinism guard", () => {
  it("does not use forbidden nondeterministic APIs or explicit any", () => {
    const files = collectFiles(join(process.cwd(), "src", "sim"));
    const forbidden = ["Math.random", "Date.now", "performance.now", ": any", " as any"];
    for (const file of files) {
      const content = readFileSync(file, "utf8");
      for (const token of forbidden) {
        expect(content, `${file} contains ${token}`).not.toContain(token);
      }
    }
  });
});
