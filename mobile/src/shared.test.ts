import fs from "node:fs";
import { builtinModules } from "node:module";
import path from "node:path";

import { sampleWeek } from "~/utils/sample-week";

const WEB = path.resolve(__dirname, "../../src");
const FORBIDDEN = /^(next|react|react-dom|server-only|client-only|lucide-react)(\/|$)|^node:/;
const isForbidden = (name: string) => FORBIDDEN.test(name) || builtinModules.includes(name);

// Runtime imports only: types disappear in the build
function imports(file: string): string[] {
  const source = fs.readFileSync(file, "utf8");
  const calls = [...source.matchAll(/\b(?:import|require)\(\s*["']([^"']+)["']/g)].map((match) => match[1]);
  const statements = [...source.matchAll(/^\s*(?:import|export)\s+(?!type\b)(?:([^;]*?)\s+from\s+)?["']([^"']+)["']/gm)]
    .filter(([, names]) => {
      const inBraces = names?.match(/^\{([\s\S]*)\}$/)?.[1];
      return !inBraces || inBraces.split(",").some((name) => name.trim() && !name.trim().startsWith("type "));
    })
    .map((match) => match[2]);
  return [...statements, ...calls];
}

function resolve(from: string, name: string): string | null {
  const base = name.startsWith("@/") ? path.join(WEB, name.slice(2)) : name.startsWith(".") ? path.resolve(path.dirname(from), name) : null;
  if (!base) return null;
  const found = [base, `${base}.ts`, `${base}.tsx`, path.join(base, "index.ts")].find((file) => fs.existsSync(file) && fs.statSync(file).isFile());
  if (!found) throw new Error(`${name} from ${from} not found`);
  return found;
}

function sources(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sources(full);
    return /\.tsx?$/.test(entry.name) && !/\.test\./.test(entry.name) ? [full] : [];
  });
}

test("the phone repeats blocks like the web: weekdays without a cancelled Wednesday", () => {
  expect(sampleWeek().map((o) => o.date)).toEqual(["2026-11-16", "2026-11-17", "2026-11-19", "2026-11-20"]);
});

test("files shared with the web do not pull in Next.js, React or Node", () => {
  const queue = sources(__dirname).flatMap((file) =>
    imports(file)
      .filter((name) => name.startsWith("@/") || name.startsWith("."))
      .map((name) => resolve(file, name)!)
      .filter((found) => found.startsWith(WEB + path.sep)),
  );
  expect(queue.length).toBeGreaterThan(0);

  const seen = new Set<string>();
  const problems: string[] = [];
  while (queue.length > 0) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    if (/^\s*["']use (client|server)["']/.test(fs.readFileSync(file, "utf8"))) problems.push(`${file}: "use client" or "use server"`);
    for (const name of imports(file)) {
      if (isForbidden(name)) problems.push(`${file}: ${name}`);
      const next = resolve(file, name);
      if (next) queue.push(next);
    }
  }
  expect(problems).toEqual([]);
});
