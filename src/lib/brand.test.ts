import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { APP_NAME, currentTitle } from "./brand";

// The former name may stay only where changing it would break something: saved data, keys and cookies of the browser,
// addresses, and what the server recognizes the desktop and phone apps by. Longer entries go first.
const ALLOWED = [
  // The encryption of saved passwords and the name the password manager keeps the master password under
  "rhytm-secret:v",
  "Sejf rhytm (hasło główne)",
  "rhytm-vault-log:",
  "rhytm-vault-tries:",
  "rhytm-sejf",
  // The format of the exported file and the time of the last export
  "rhytm-eksport",
  "rhytm-ostatni-eksport:",
  // Cookies and keys in the browser
  "rhytm_krotka_sesja",
  "rhytm_nowosci",
  "rhytm_proby",
  "rhytm_przypomnienia_pozniej",
  "rhytm_recovery",
  "rhytm_sekcje",
  "rhytm_sidebar",
  "rhytm_sport_ask",
  "rhytm_szybko",
  "rhytm:ostatnie-ikony:",
  "rhytm:powiadomienia-pokazane",
  "rhytm:wpis-treningu:",
  // Events of the window
  "rhytm:database-failed",
  "rhytm:limit",
  "rhytm:new-page",
  "rhytm:page",
  "rhytm:quick-add",
  "rhytm:search",
  // The desktop and phone apps
  "rhytm://auth/callback",
  "rhytmDesktop",
  "RhytmDesktop/",
  "RhytmPhone/",
  "x-rhytm-version",
  "@rhytm/rhytm",
  // The title the database writes; currentTitle() replaces it
  'title === "rhytm"',
  // The mailbox that works today
  "kontakt@rhytm.pl",
  // Words that make a master password weak
  "humaday rhytm rytm",
  // The mark of our changes in the shadcn components
  "// rhytm:",
  "/* rhytm:",
];

const ROOT = path.resolve(__dirname, "../..");
const files = (folder: string) =>
  readdirSync(path.join(ROOT, folder), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(tsx?|css|js|html|svg)$/.test(entry.name) && !/\.test\.tsx?$|^test-data\.ts$|^brand\.test/.test(entry.name))
    .map((entry) => path.join(entry.parentPath, entry.name));
// Read once, before the tests: with the whole suite running, reading every file takes seconds
const former = [...files("src"), ...files("public"), ...files("supabase/templates")]
  .map((file) => ({ file, text: readFileSync(file, "utf8") }))
  .filter(({ text }) => /rhytm/i.test(text));
const without = (line: string) => ALLOWED.reduce((rest, allowed) => rest.replaceAll(allowed, ""), line);

describe("the name of the app", () => {
  it("the former name stays only in the listed places", () => {
    const found = former.flatMap(({ file, text }) =>
      text.split(/\r?\n/).flatMap((line, i) => (/rhytm/i.test(without(line)) ? [`${path.relative(ROOT, file)}:${i + 1} ${line.trim()}`] : [])),
    );
    expect(found).toEqual([]);
  });

  it("every exception on the list is still needed", () => {
    const text = former.map((entry) => entry.text).join("\n");
    expect(ALLOWED.filter((allowed) => !text.includes(allowed))).toEqual([]);
  });

  it("a reminder from the database gets the current name", () => {
    expect([currentTitle("rhytm"), currentTitle("Za 5 min: rhytm")]).toEqual([APP_NAME, "Za 5 min: rhytm"]);
  });

  it("files that cannot import the name repeat it", () => {
    expect(readFileSync(path.join(ROOT, "public/sw.js"), "utf8")).toContain(`data.title || "${APP_NAME}"`);
    for (const file of files("supabase/templates")) expect(readFileSync(file, "utf8")).toContain(`alt="${APP_NAME}"`);
    const subjects = readFileSync(path.join(ROOT, "supabase/config.toml"), "utf8").split(/\r?\n/).filter((line) => /^subject = /.test(line));
    expect(subjects).toHaveLength(5);
    for (const subject of subjects) expect(subject).toContain(APP_NAME);
  });
});
