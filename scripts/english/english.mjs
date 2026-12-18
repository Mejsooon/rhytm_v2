// Moves the codebase from Polish to English, one folder at a time. See scripts/english/README.md.
//   node scripts/english/english.mjs list <path...>           Polish-looking names, strings, test titles and comments
//   node scripts/english/english.mjs apply <plan.json> <path...>
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

const ROOT = process.cwd();
const GLOSSARY = path.join(import.meta.dirname, "glossary.json");
const CODE = /\.(ts|tsx|mjs)$/;
const toKey = (file) => path.relative(ROOT, file).replaceAll("\\", "/");

export const readGlossary = () => JSON.parse(readFileSync(GLOSSARY, "utf8"));
// Names a file must not change because something outside the code uses them, from `keep` in the glossary: { path: [names] }
export const keptNames = (file, { keep } = readGlossary()) => new Set(Object.entries(keep).flatMap(([prefix, names]) => (file.startsWith(prefix) ? names : [])));
export const trackedFiles = (...paths) =>
  execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "--", ...paths], { encoding: "utf8", maxBuffer: 1e8 })
    .split("\n")
    .filter((f) => CODE.test(f) && f !== "src/types/database.ts" && existsSync(f));

export const parse = (file, text = readFileSync(file, "utf8")) =>
  ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : file.endsWith("mjs") ? ts.ScriptKind.JS : ts.ScriptKind.TS);

const walk = (node, visit) => {
  visit(node);
  ts.forEachChild(node, (child) => walk(child, visit));
};
export const words = (name) => name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2").toLowerCase().split(/[^a-ząćęłńóśźż]+/).filter((w) => w.length > 1);

// Words used by the libraries' own typings stand in for an English dictionary
function englishWords() {
  const known = new Set(readGlossary().known);
  const dirs = ["typescript/lib", "@types/react", "@types/node", "@types/react-dom", "lucide-react/dist", "@playwright/test", "playwright-core/types", "vitest/dist", "zod/v4", "radix-ui/dist", "date-fns", "next/dist/server", "next/dist/client"];
  for (const dir of dirs) {
    const full = path.join(ROOT, "node_modules", dir);
    if (!existsSync(full)) continue;
    for (const file of ts.sys.readDirectory(full, [".d.ts"], ["**/locale/**"], undefined, 4)) {
      for (const id of ts.sys.readFile(file).match(/[A-Za-z]{2,}/g) ?? []) for (const w of words(id)) known.add(w);
    }
  }
  for (const w of readGlossary().polish) known.delete(w);
  return known;
}

const isDeclaredName = (id) => id.parent?.name === id || (ts.isBindingElement(id.parent) && id.parent.propertyName === id) || (ts.isShorthandPropertyAssignment(id.parent) && id.parent.name === id);

// Values the code compares or selects by, as opposed to text shown to the user
const isCodeString = (node) => ts.isStringLiteralLike(node) && /^[a-z][a-z0-9]*([-_:][a-z0-9]+)*$/.test(node.text) && !ts.isImportDeclaration(node.parent) && !ts.isExternalModuleReference(node.parent);

export const titleNode = (node) => {
  if (!ts.isCallExpression(node)) return null;
  const root = node.expression.getText().split(/[.(]/)[0];
  const [first] = node.arguments;
  return ["it", "test", "describe"].includes(root) && first && (ts.isStringLiteralLike(first) || ts.isTemplateExpression(first)) ? first : null;
};

// Is the node inside vi.mock("...the moved module...")?
function mocks(node, importPath, inModule) {
  for (let n = node; n; n = n.parent) {
    if (!ts.isCallExpression(n) || n.expression.getText() !== "vi.mock") continue;
    const from = n.arguments[0]?.text ?? "";
    return (importPath && from.includes(importPath)) || (inModule && from.startsWith("./"));
  }
  return false;
}

const DIRECTIVE = /eslint-|@ts-|prettier-|webpack|@vitest|istanbul|c8 ignore|#__PURE__|<reference/;
// Comment blocks: adjacent // lines count as one
export function comments(sf) {
  const text = sf.text;
  const found = new Map();
  const literals = []; // text that can look like a comment
  const emptyJsx = new Map(); // {/* comment */}: position after "{" → whole expression
  const add = (pos) => {
    for (const range of [...(ts.getLeadingCommentRanges(text, pos) ?? []), ...(ts.getTrailingCommentRanges(text, pos) ?? [])]) found.set(range.pos, range);
  };
  walk(sf, (node) => {
    if (ts.isJsxText(node)) return void literals.push([node.pos, node.end]);
    if (ts.isJsxExpression(node) && !node.expression) emptyJsx.set(node.getStart() + 1, [node.getStart(), node.getEnd()]);
    add(node.getFullStart());
    add(node.getEnd());
    // Punctuation has no node of its own, and comments hang on it too: `x: 1, // …`, `if (x) { // …`
    for (const child of node.getChildren(sf)) if (child.kind <= ts.SyntaxKind.LastToken && child.kind !== ts.SyntaxKind.JsxText) add(child.getFullStart());
  });
  const blocks = [];
  for (const range of [...found.values()].sort((a, b) => a.pos - b.pos)) {
    if (literals.some(([start, end]) => range.pos >= start && range.pos < end)) continue;
    const lineStart = text.lastIndexOf("\n", range.pos - 1) + 1;
    const own = text.slice(lineStart, range.pos).trim() === "";
    const line = range.kind === ts.SyntaxKind.SingleLineCommentTrivia;
    const directive = DIRECTIVE.test(text.slice(range.pos, range.end));
    const last = blocks.at(-1);
    if (last?.line && line && own && last.own && !directive && !last.directive && /^\r?\n[ \t]*$/.test(text.slice(last.end, range.pos))) last.end = range.end;
    else blocks.push({ pos: range.pos, end: range.end, line, own, lineStart, directive });
  }
  return blocks
    .filter((b) => !b.directive)
    .map((b) => {
      const around = emptyJsx.get(b.pos);
      const jsx = around && around[1] === b.end + 1;
      const body = text.slice(b.pos, b.end).replace(/^\/\*+|\*\/$/g, "").split(/\r?\n/).map((l) => l.replace(/^\s*(\/\/|\*)\s?/, "").trim()).join(" ").trim();
      return { ...b, jsx, body };
    });
}

const lineOf = (sf, pos) => sf.getLineAndCharacterOfPosition(pos).line;
const lineText = (sf, line) => sf.text.split("\n")[line]?.trim().slice(0, 110) ?? "";

export function list(paths) {
  const english = englishWords();
  const { names: translated, polish } = readGlossary();
  const foreign = (name) => /[ąćęłńóśźż]/i.test(name) || words(name).some((w) => !english.has(w) || polish.includes(w));
  const names = new Map();
  const strings = new Map();
  const out = [];
  for (const file of trackedFiles(...paths)) {
    const sf = parse(file);
    const fileOut = [];
    walk(sf, (node) => {
      if (ts.isIdentifier(node) && isDeclaredName(node) && !ts.isImportSpecifier(node.parent) && foreign(node.text)) {
        const entry = names.get(node.text) ?? { count: 0, where: `${path.basename(file)}: ${lineText(sf, lineOf(sf, node.getStart()))}` };
        entry.count += 1;
        entry.key ||= isPropertyName(node);
        names.set(node.text, entry);
      }
      if (isCodeString(node) && foreign(node.text)) strings.set(node.text, strings.get(node.text) ?? `${path.basename(file)}: ${lineText(sf, lineOf(sf, node.getStart()))}`);
      if (ts.isJsxAttribute(node) && /^data-/.test(node.name.getText()) && foreign(node.name.getText())) strings.set(node.name.getText(), path.basename(file));
      const title = titleNode(node);
      if (title) fileOut.push(`T${lineOf(sf, title.getStart()) + 1} ${title.getText().slice(1, -1)}`);
    });
    for (const c of comments(sf)) fileOut.push(`C${lineOf(sf, c.pos) + 1} ${c.body}${c.own ? `  ⟶ ${lineText(sf, lineOf(sf, c.end) + 1)}` : "  (end of line)"}`);
    if (fileOut.length) out.push(`\n## ${file}`, ...fileOut);
  }
  const ready = [...names].filter(([n]) => translated[n]);
  const row = ([n, e]) => `${n}${translated[n] ? ` → ${translated[n]}` : ""}${e.key ? " (key)" : ""} ×${e.count}  ${e.where}`;
  return [
    `# names already in the glossary: ${ready.length}. They change unless "keep" lists them`,
    ...ready.map(row),
    "# names",
    ...[...names].filter(([n]) => !translated[n]).map(row),
    "# strings",
    ...[...strings].map(([s, w]) => `${s}  ${w}`),
    ...out,
  ].join("\n");
}

function languageService() {
  const config = ts.getParsedCommandLineOfConfigFile(path.join(ROOT, "tsconfig.json"), {}, { ...ts.sys, onUnRecoverableConfigFileDiagnostic: console.error });
  const host = {
    getScriptFileNames: () => config.fileNames.filter((f) => !f.includes("/.next/")),
    getScriptVersion: () => "1",
    getScriptSnapshot: (f) => (existsSync(f) ? ts.ScriptSnapshot.fromString(readFileSync(f, "utf8")) : undefined),
    getCurrentDirectory: () => ROOT,
    getCompilationSettings: () => config.options,
    getDefaultLibFileName: ts.getDefaultLibFilePath,
    fileExists: ts.sys.fileExists,
    readFile: ts.sys.readFile,
    readDirectory: ts.sys.readDirectory,
    directoryExists: ts.sys.directoryExists,
    getDirectories: ts.sys.getDirectories,
  };
  return ts.createLanguageService(host);
}

const scopeOf = (decl) => {
  if (ts.isParameter(decl) || ts.isTypeParameterDeclaration(decl)) return decl.parent;
  for (let n = decl.parent; n; n = n.parent) {
    if (ts.isParameter(n)) return n.parent;
    if (ts.isBlock(n) || ts.isSourceFile(n) || ts.isCaseBlock(n) || ts.isForStatement(n) || ts.isForOfStatement(n) || ts.isForInStatement(n) || ts.isModuleBlock(n) || ts.isCatchClause(n)) return n;
  }
  return decl.getSourceFile();
};
const isPropertyName = (id) => {
  const p = id.parent;
  return (
    (ts.isPropertyAccessExpression(p) && p.name === id) ||
    (ts.isQualifiedName(p) && p.right === id) ||
    ((ts.isPropertyAssignment(p) || ts.isPropertySignature(p) || ts.isPropertyDeclaration(p) || ts.isMethodSignature(p) || ts.isMethodDeclaration(p) || ts.isJsxAttribute(p) || ts.isEnumMember(p)) && p.name === id) ||
    (ts.isBindingElement(p) && p.propertyName === id) ||
    ((ts.isImportSpecifier(p) || ts.isExportSpecifier(p)) && p.propertyName === id)
  );
};

// Address parameters of a page: `searchParams: Promise<{ dzien?: string }>`, also through a type of the same file
export const isUrlParameter = (node, seen = new Set()) => {
  for (let n = node.parent; n; n = n.parent) {
    if (ts.isPropertySignature(n) && n.name !== node && ["params", "searchParams"].includes(n.name.getText())) return true;
    if (!ts.isTypeAliasDeclaration(n) && !ts.isInterfaceDeclaration(n)) continue;
    if (seen.has(n)) return false; // a type that refers to itself
    seen.add(n);
    let used = false;
    walk(n.getSourceFile(), (id) => {
      if (id !== n.name && ts.isIdentifier(id) && id.text === n.name.text && ts.isTypeReferenceNode(id.parent)) used ||= isUrlParameter(id, seen);
    });
    return used;
  }
  return false;
};

// Only the keys of address parameters stay; a type alias around them can be renamed
export const mustKeep = (id, kept) => isPropertyName(id) && (isUrlParameter(id) || kept.has(id.text));

// The second pass would turn a → b → c into a → c, so such renames need separate plans
export function chains(map) {
  return Object.entries(map).filter(([from, to]) => from !== to && Object.hasOwn(map, to) && map[to] !== to).map(([from, to]) => `rename chain, split it into two plans: ${from} → ${to} → ${map[to]}`);
}

// A renamed symbol must not capture, or be captured by, another one with the same final name
function collisions(checker, sf, finalName) {
  const symbols = new Map();
  const refs = [];
  walk(sf, (node) => {
    if (!ts.isIdentifier(node) || isPropertyName(node)) return;
    const symbol = ts.isShorthandPropertyAssignment(node.parent) ? checker.getShorthandAssignmentValueSymbol(node.parent) : checker.getSymbolAtLocation(node);
    const decl = symbol?.declarations?.find((d) => d.getSourceFile() === sf);
    if (!decl) return;
    if (!symbols.has(symbol)) symbols.set(symbol, { decl, scope: scopeOf(decl), name: null });
    const name = finalName(node);
    symbols.get(symbol).name = name;
    refs.push({ node, symbol, name });
  });
  const inside = (node, scope) => {
    for (let n = node; n; n = n.parent) if (n === scope) return true;
    return false;
  };
  const problems = new Set();
  const byName = Map.groupBy(refs, (r) => r.name);
  for (const [symbol, s] of symbols) {
    for (const r of byName.get(s.name) ?? []) {
      if (r.symbol === symbol || !inside(r.node, s.scope)) continue;
      // Shared before the rename too, such as a type and a value of one name
      if (s.decl.name?.getText?.() === r.node.text) continue;
      const other = symbols.get(r.symbol).scope;
      if (other !== s.scope && inside(other, s.scope)) continue;
      problems.add(`${toKey(sf.fileName)}:${lineOf(sf, r.node.getStart()) + 1} "${s.name}" (${s.decl.name?.getText?.() ?? "?"} vs ${r.node.text})`);
    }
  }
  return problems;
}

/** One pass of `migrate`. plan: { names: {old: new}, fileNames: {"file": {old: new}}, at: {"file": {line: {old: new}}}, strings: {old: new} (inside the paths), testIds: {old: new} (everywhere), importPath, titles: {"file": {line: text}}, comments: {"file": {line: text}} }
 *  Comments that are not listed are deleted. */
export function apply(plan, paths) {
  const service = languageService();
  const program = service.getProgram();
  const checker = program.getTypeChecker();
  const glossary = readGlossary();
  const names = { ...glossary.names, ...plan.names };
  const targets = trackedFiles(...paths);
  const edits = new Map(); // file → Map(start → {end, text | prop, value})
  const at = (file) => edits.get(file) ?? edits.set(file, new Map()).get(file);
  const notes = [];
  const queue = [];
  const seen = new Set();
  const problems = new Set();

  for (const file of targets) {
    const sf = program.getSourceFile(path.join(ROOT, file).replaceAll("\\", "/"));
    if (!sf) {
      notes.push(`not in tsconfig: ${file}`);
      continue;
    }
    const local = { ...names, ...plan.fileNames?.[file] };
    for (const chain of chains(local)) problems.add(chain);
    const kept = keptNames(file, glossary);
    walk(sf, (node) => {
      if (kept.has(node.text) && isPropertyName(node)) return;
      if (!ts.isIdentifier(node) || !isDeclaredName(node) || ts.isImportSpecifier(node.parent) || ts.isImportClause(node.parent)) return;
      const exact = plan.at?.[file]?.[lineOf(sf, node.getStart()) + 1];
      const renames = exact && Object.hasOwn(exact, node.text) ? exact : local;
      if (Object.hasOwn(renames, node.text) && renames[node.text] !== node.text) queue.push([sf.fileName, node.getStart(), renames[node.text]]);
    });
  }

  while (queue.length) {
    const [file, pos, name] = queue.shift();
    if (seen.has(`${file}:${pos}`)) continue;
    const locations = service.findRenameLocations(file, pos, false, false, { providePrefixAndSuffixTextForRename: true }) ?? [];
    if (!locations.length) notes.push(`cannot rename at ${toKey(file)}:${pos}`);
    for (const l of locations) {
      const key = toKey(l.fileName);
      if (key.startsWith("node_modules") || key.startsWith(".next")) {
        problems.add(`library symbol: ${name} in ${key}`);
        continue;
      }
      const target = ts.getTokenAtPosition(program.getSourceFile(l.fileName), l.textSpan.start);
      if (mustKeep(target, keptNames(key, glossary))) {
        problems.add(`${key}:${lineOf(target.getSourceFile(), target.getStart()) + 1} "${target.text}" is used outside the code; add it to "keep" in the glossary for every file that uses it`);
        continue;
      }
      const spot = at(key).get(l.textSpan.start) ?? { end: l.textSpan.start + l.textSpan.length };
      if (l.prefixText) spot.value = name;
      else if (l.suffixText) spot.prop = name;
      else {
        if (spot.text && spot.text !== name) problems.add(`two names for one symbol: ${spot.text} / ${name} in ${key}`);
        spot.text = name;
        seen.add(`${l.fileName}:${l.textSpan.start}`);
      }
      at(key).set(l.textSpan.start, spot);
      // An import without an alias takes the new name too, instead of `new as old`
      const specifier = target.parent;
      if ((l.prefixText || l.suffixText) && (ts.isImportSpecifier(specifier) || ts.isExportSpecifier(specifier)) && !specifier.propertyName) {
        if (!spot.alias) queue.push([l.fileName, l.textSpan.start, name]);
        spot.alias = true;
      }
    }
  }

  for (const [file, spots] of edits) {
    const sf = program.getSourceFile(path.join(ROOT, file).replaceAll("\\", "/"));
    const finalName = (node) => {
      const spot = spots.get(node.getStart());
      return spot ? (spot.value ?? spot.text ?? (spot.alias ? spot.prop : null) ?? node.text) : node.text;
    };
    for (const p of collisions(checker, sf, finalName)) problems.add(p);
  }
  if (problems.size) return { problems: [...problems], notes };

  const changes = new Map();
  for (const [file, spots] of edits)
    changes.set(
      file,
      [...spots].map(([start, s]) => {
        const old = readFileSync(file, "utf8").slice(start, s.end);
        if (s.text) return { start, end: s.end, text: s.text };
        const [prop, value] = [s.prop ?? old, s.value ?? (s.alias ? s.prop : old)];
        return { start, end: s.end, text: prop === value ? prop : `${prop}${s.alias ? " as " : ": "}${value}` };
      }),
    );

  // Plain strings have no symbol: exact matches in the module, its users' tests and e2e
  const exported = new Map();
  for (const file of targets)
    for (const statement of parse(file).statements) {
      if (!statement.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) continue;
      const local = { ...names, ...plan.fileNames?.[file] };
      for (const d of statement.declarationList?.declarations ?? [statement]) if (d.name && ts.isIdentifier(d.name) && local[d.name.text]) exported.set(d.name.text, local[d.name.text]);
    }
  // A string used as a type is renamed wherever that type reaches
  for (const file of plan.strings ? targets : []) {
    const sf = parse(file);
    walk(sf, (node) => {
      if (!ts.isLiteralTypeNode(node) || !ts.isStringLiteral(node.literal) || !Object.hasOwn(plan.strings, node.literal.text)) return;
      for (const l of service.findRenameLocations(path.join(ROOT, file).replaceAll("\\", "/"), node.literal.getStart() + 1, false, false, {}) ?? []) {
        const key = toKey(l.fileName);
        if (targets.includes(key)) continue;
        const list = changes.get(key) ?? changes.set(key, []).get(key);
        if (!list.some((c) => c.start === l.textSpan.start)) list.push({ start: l.textSpan.start, end: l.textSpan.start + l.textSpan.length, text: plan.strings[node.literal.text] });
      }
    });
  }
  const testIds = Object.keys(plan.testIds ?? {});
  const others = trackedFiles("src", "e2e").filter((f) => {
    const text = readFileSync(f, "utf8");
    return (/\.test\./.test(f) && text.includes(plan.importPath ?? "\0")) || testIds.some((id) => text.includes(id));
  });
  for (const file of new Set([...targets, ...others])) {
    const strings = targets.includes(file) ? { ...plan.strings, ...plan.testIds } : (plan.testIds ?? {});
    const sf = parse(file);
    const list = changes.get(file) ?? changes.set(file, []).get(file);
    const taken = new Set(list.map((c) => c.start));
    const push = (node, text) => !taken.has(node.getStart()) && taken.add(node.getStart()) && list.push({ start: node.getStart(), end: node.getEnd(), text });
    walk(sf, (node) => {
      if (ts.isStringLiteralLike(node) && Object.hasOwn(strings, node.text) && !ts.isJsxText(node)) push(node, node.getText()[0] + strings[node.text] + node.getText()[0]);
      if (ts.isIdentifier(node) && ts.isPropertyAssignment(node.parent) && node.parent.name === node && Object.hasOwn(strings, node.text) && !taken.has(node.getStart()))
        notes.push(`${file}:${lineOf(sf, node.getStart()) + 1} key "${node.text}" keeps its name, but the string "${node.text}" is renamed`);
      // Keys of vi.mock factories are not linked to the module they replace
      if (ts.isIdentifier(node) && ts.isPropertyAssignment(node.parent) && node.parent.name === node && exported.has(node.text) && mocks(node, plan.importPath, targets.includes(file))) push(node, exported.get(node.text));
      const title = titleNode(node);
      const text = title && plan.titles?.[file]?.[lineOf(sf, title.getStart()) + 1];
      if (text) push(title, ts.isTemplateExpression(title) ? `\`${text}\`` : JSON.stringify(text));
    });
    if (!targets.includes(file) || plan.keepComments) continue;
    for (const c of comments(sf)) {
      const kept = plan.comments?.[file]?.[lineOf(sf, c.pos) + 1];
      list.push(...commentChange(sf, c, kept));
    }
  }

  const originals = new Map();
  for (const [file, list] of changes) {
    if (!list.length) continue;
    let text = readFileSync(file, "utf8");
    originals.set(file, text);
    for (const c of list.sort((a, b) => b.start - a.start)) text = text.slice(0, c.start) + c.text + text.slice(c.end);
    writeFileSync(file, text);
  }
  return { problems: [], notes, originals };
}

// `{ dane }` hides a property and a variable under one name. The first pass splits them into `{ dane: inbox }`,
// the second one renames the property, and this closes pairs that ended up with equal names.
function collapseShorthand(files) {
  for (const file of files) {
    const sf = parse(file);
    const cuts = [];
    walk(sf, (node) => {
      const pair = ts.isPropertyAssignment(node) ? [node.name, node.initializer] : ts.isBindingElement(node) && node.propertyName ? [node.propertyName, node.name] : null;
      if (pair?.every(ts.isIdentifier) && pair[0].text === pair[1].text) cuts.push([pair[0].getStart(), pair[1].getStart()]);
    });
    if (!cuts.length) continue;
    let text = readFileSync(file, "utf8");
    for (const [start, end] of cuts.reverse()) text = text.slice(0, start) + text.slice(end);
    writeFileSync(file, text);
  }
}

export function migrate(plan, paths) {
  const first = apply(plan, paths);
  if (first.problems.length) return first;
  const { names, fileNames } = plan;
  // Comments survive this pass: they are already in their final form
  const second = apply({ names, fileNames, keepComments: true }, paths);
  if (second.problems.length) {
    for (const [file, text] of first.originals) writeFileSync(file, text);
    return { problems: second.problems, notes: second.notes };
  }
  const files = [...new Set([...first.originals.keys(), ...second.originals.keys()])];
  collapseShorthand(files);
  learn(plan);
  return { problems: [], notes: [...first.notes, ...second.notes], files };
}

// The check knows Polish words only from the glossary, so every plan adds its own
export function learn(plan) {
  const english = englishWords();
  const glossary = readGlossary();
  const maps = [plan.names ?? {}, ...Object.values(plan.fileNames ?? {}), ...Object.values(plan.at ?? {}).flatMap(Object.values)];
  for (const to of maps.flatMap(Object.values)) for (const w of words(to)) english.add(w);
  glossary.polish = [...new Set([...glossary.polish, ...maps.flatMap(Object.keys).flatMap(words).filter((w) => w.length > 2 && !english.has(w))])].sort();
  writeFileSync(GLOSSARY, `${JSON.stringify(glossary, null, 2)}\n`);
}

const WIDTH = 120;
function commentChange(sf, c, text) {
  const source = sf.text;
  if (text) {
    if (!c.line) return [{ start: c.pos, end: c.end, text: source.startsWith("/**", c.pos) ? `/** ${text} */` : `/* ${text} */` }];
    const indent = c.own ? source.slice(c.lineStart, c.pos) : "";
    const lines = [""];
    for (const word of text.split(" ")) {
      if (c.own && lines.at(-1) && `${indent}// ${lines.at(-1)} ${word}`.length > WIDTH) lines.push(word);
      else lines[lines.length - 1] += (lines.at(-1) ? " " : "") + word;
    }
    return [{ start: c.pos, end: c.end, text: lines.map((l) => `// ${l}`).join(`\n${indent}`) }];
  }
  let [start, end] = c.jsx ? [c.pos - 1, c.end + 1] : [c.pos, c.end];
  const lineStart = source.lastIndexOf("\n", start - 1) + 1;
  if (source.slice(lineStart, start).trim() === "" && /^[ \t]*\r?\n/.test(source.slice(end))) {
    start = lineStart;
    end = source.indexOf("\n", end) + 1;
  } else while (source[start - 1] === " " || source[start - 1] === "\t") start -= 1;
  return [{ start, end, text: "" }];
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const [command, ...args] = process.argv.slice(2);
  if (command === "list") console.log(list(args));
  else if (command === "apply") {
    const result = migrate(JSON.parse(readFileSync(args[0], "utf8")), args.slice(1));
    console.log(JSON.stringify(result, null, 1));
    if (result.problems.length) process.exit(1);
  } else console.error("Usage: english.mjs list <path...> | apply <plan.json> <path...>");
}
