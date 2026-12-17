# Moving the code to English

The rules are in `CLAUDE.md` ("Kod"). This folder holds the tool, the shared glossary and the check that keeps finished folders English.

## One module, one pull request

1. `node scripts/english/english.mjs list <folder> > test-results/list.txt` prints the Polish names, code strings, test titles and comments. Read this instead of the whole module; open a file only when a name is unclear.
2. Write a plan as JSON in `test-results/` (the folder is ignored by git). Every field is optional:

   | Field | Content |
   |-------|---------|
   | `names` | `{ old: new }` for the whole folder, on top of `glossary.json` |
   | `fileNames` | `{ file: { old: new } }`, wins over `names` in that file |
   | `strings` | `{ old: new }`, code strings inside the folder, such as union members |
   | `testIds` | `{ old: new }`, also replaced in e2e and other modules |
   | `titles` | `{ file: { line: text } }`, test titles by the `T` line numbers |
   | `comments` | `{ file: { line: text } }`, by the `C` line numbers. **A comment that is not listed is deleted** |
   | `importPath` | for example `features/notifications`, so `vi.mock` of the module in other folders follows |

3. `node scripts/english/english.mjs apply <plan.json> <folder>`. When a new name is already taken in some scope, nothing is written and `problems` lists the places.
4. Rename Polish file names with `git mv` and fix the imports; the tool does not do that.
5. Add names that other modules also use to `glossary.json`, and the folder to `done`.
6. `pnpm -s typecheck`, `pnpm -s lint`, `pnpm -s test`, then read the diff.

**What the list cannot see:** Polish words that are also English ones (`to`, `data`, `ten`, `on`, `pod`, `my`) and one-letter names taken from Polish words (`w` for "wpis", `z` for "zmiany"). Look for them while reading the diff and fix them with a second plan that has `"keepComments": true` and `fileNames`.

## Do not translate

Interface texts, page addresses, database names, `localStorage` keys, the export format, values sent to or read from the database, and old migrations. The `strings` section of the list mixes those with plain code strings, so check where a value goes before adding it to the plan.

## Order

Shared parts first, because every module uses them: `src/components`, `src/lib`. Then `profile`, `tasks`, `modules`, `plan`, `help`, `categories`, `search` together, `auth` and `onboarding`, `vault` and `passwords`, `settings`, `food`, `learn`, `money`, `travel`, `habits`, `today`, `projects`, `calendar`, `pages`, `sport`, and last `src/app` with `e2e`.
