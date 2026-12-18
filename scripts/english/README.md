# Moving the code to English

The rules are in `CLAUDE.md` ("Kod"). This folder holds the tool, the shared glossary and the check that keeps finished folders English.

## One module, one pull request

1. `node scripts/english/english.mjs list <folder> > test-results/list.txt` prints the Polish names, code strings, test titles and comments. Read this instead of the whole module; open a file only when a name is unclear. `(key)` marks object keys: check whether something outside the code reads them (see "Do not translate").
2. Write a plan as JSON in `test-results/` (the folder is ignored by git). Every field is optional:

   | Field | Content |
   |-------|---------|
   | `names` | `{ old: new }` for the whole folder, on top of `glossary.json` |
   | `fileNames` | `{ file: { old: new } }`, wins over `names` in that file |
   | `at` | `{ file: { line: { old: new } } }`, one declaration, for names with several meanings; wins over `fileNames` |
   | `strings` | `{ old: new }`, code strings inside the folder, such as union members |
   | `testIds` | `{ old: new }`, also replaced in e2e and other modules |
   | `titles` | `{ file: { line: text } }`, test titles by the `T` line numbers |
   | `comments` | `{ file: { line: text } }`, by the `C` line numbers. **A comment that is not listed is deleted** |
   | `importPath` | for example `features/notifications`, so `vi.mock` of the module in other folders follows |

3. `node scripts/english/english.mjs apply <plan.json> <folder>`. When a rename is unsafe, nothing is written and `problems` lists the places. Read `notes` too. On success the Polish words from the plan go to `polish` in the glossary, which the check uses.
4. Rename Polish file names with `git mv` and fix the imports; the tool does not do that.
5. Add names that other modules also use to `glossary.json`, and the folder to `done`.
6. `pnpm -s typecheck`, `pnpm -s lint`, `pnpm -s test`, then read the diff.

**What the list cannot see:** Polish words that are also English ones (`to`, `data`, `ten`, `on`, `pod`, `my`) and one-letter names taken from Polish words (`w` for "wpis", `z` for "zmiany"). Look for them while reading the diff and fix them with a second plan that has `"keepComments": true` and `fileNames`.

**What the tool cannot link:** keys in `CustomEvent` `detail`, `group/name` classes, and `data-*` attributes or ids used in selectors. Rename both ends by hand, and `grep` the whole repo for the old text. Keys behind `Record<string, …>` and values of mocked hooks in tests are not linked either.

**What the tool links too well:** a glossary name that is a key of a module not moved yet, such as `zapisz` from `useSave`, changes in every module that uses it. Put it in `keep` for your folders while you work and take it out at the end.

## Do not translate

Interface texts, page addresses, database names, `localStorage` keys, the export format, values sent to or read from the database, and old migrations. The list cannot tell those apart from plain code:

- **Names:** glossary names change on their own, also when they are object keys. Put keys that must stay in `keep` in `glossary.json`, for example `"src/app/(app)/podroze": ["dzien"]`, for every folder that uses them. Variables with that name are still renamed. The tool itself refuses only address parameters: the type of `params` or `searchParams`, inline or declared in the same file.
- **Strings:** check where a value goes before adding it to the plan.

## Status

Every folder in `src` and `e2e` is done (the last ones on 2026-12-18) and listed in `done`, so the check covers new code there too. Still Polish: `scripts/` outside this folder, `public/sw.js`, `.github/workflows`, `.env.example`, `supabase/` (old migrations, pgTAP tests, `config.toml`). The tool reads only `.ts`, `.tsx` and `.mjs`; translate comments in other files by hand.
