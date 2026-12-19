// Lets Node run the app's TypeScript files as they are: "@/…" and imports without an extension.
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const src = new URL("../../src/", import.meta.url);

registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.includes("/node_modules/") || (!specifier.startsWith("@/") && !specifier.startsWith("."))) return next(specifier, context);
    const target = specifier.startsWith("@/") ? new URL(specifier.slice(2), src) : new URL(specifier, context.parentURL);
    for (const ending of ["", ".ts", "/index.ts"]) {
      const file = fileURLToPath(target) + ending;
      if (/\.(m?[jt]s|json)$/.test(file) && existsSync(file)) return { ...next(pathToFileURL(file).href, context), ...(file.endsWith(".ts") && { format: "module-typescript" }) };
    }
    return next(specifier, context);
  },
});
