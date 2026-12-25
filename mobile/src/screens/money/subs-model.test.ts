import type { Subscription } from "@/features/money/subscriptions";

import { money } from "./sample-money";
import { dueFrom, newSub, readSub, remindText, subDraftOf, subFacts, subsPageOf } from "./subs-model";

const sub = (over: Partial<Subscription>): Subscription => ({ rowId: "a", name: "A", initials: "A", kind: { id: "fun", label: "Rozrywka" }, price: 4300, cycle: "month", anchor: "2026-08-18", next: "2026-11-18", days: 1, active: true, soon: true, remind: true, accountId: null, createdOn: "2026-08-18", ...over });
const cloud = { id: "cloud", label: "Chmura" };
const list = [
  sub({ rowId: "n", name: "Netflix" }),
  sub({ rowId: "g", name: "Google One", kind: cloud, price: 4699, next: "2026-12-12", anchor: "2026-08-12", days: 25, soon: false }),
  sub({ rowId: "i", name: "iCloud+", kind: cloud, price: 499, next: "2026-12-15", anchor: "2026-08-15", days: 28, soon: false }),
  sub({ rowId: "s", name: "Strava", kind: { id: "sport", label: "Sport" }, price: 24_000, cycle: "year", next: "2027-02-10", anchor: "2027-02-10", days: 85, soon: false }),
  sub({ rowId: "d", name: "Disney+", active: false, soon: false }),
];
const data = { ...money, subs: { ...money.subs, subs: list } };

it("groups the subscriptions and counts only the active ones", () => {
  const page = subsPageOf(data, null);
  expect(page.lead).toBe("4 aktywne, 1 wstrzymana");
  expect(page.numbers.map(({ value }) => value)).toEqual(["114,98\u00a0zł", "1\u00a0380\u00a0zł", "43,00\u00a0zł", "0,00\u00a0zł"]);
  expect(page.groups.map(({ title, rows }) => [title, rows.map((row) => row.sub.name)])).toEqual([
    ["Odnowienia w 7 dni", ["Netflix"]],
    ["Aktywne", ["Google One", "iCloud+", "Strava"]],
    ["Wstrzymane", ["Disney+"]],
  ]);
  expect(page.groups[1].rows[2].detail).toBe("10.02.2027, za 85 dni");
  expect(page.kinds.map(({ label }) => label)).toEqual(["Chmura", "Rozrywka", "Sport"]);
});

it("counts the current month also when another one is on the screen", () => {
  expect(subsPageOf({ ...data, month: "2026-10", txs: [] }, null).numbers).toEqual(subsPageOf(data, null).numbers);
});

it("advises to pause the cheaper cloud, but not over a filtered list", () => {
  expect(subsPageOf(data, null).clouds).toMatchObject({ title: "Dwie chmury, 51,98\u00a0zł miesięcznie", text: "Google One pewnie wystarczy. iCloud+ możesz wstrzymać przed odnowieniem 15.12.", cheapest: { rowId: "i" } });
  const filtered = subsPageOf(data, "Rozrywka");
  expect(filtered.clouds).toBeNull();
  expect(filtered.groups.flatMap(({ rows }) => rows.map((row) => row.sub.name))).toEqual(["Netflix", "Disney+"]);
});

it("reads a new and a changed subscription", () => {
  const draft = newSub(data, { amount: "120", name: " Domena " });
  expect(draft.next).toBe("2026-12-17");
  expect(readSub({ ...draft, cycle: "year" }, data)).toMatchObject({ effect: "Razem 124,98\u00a0zł miesięcznie, teraz 114,98\u00a0zł", missing: null, input: { name: "Domena", price: 12_000, cycle: "year", accountId: null } });
  expect(readSub(newSub(data), data)).toMatchObject({ effect: "Teraz płacisz 114,98\u00a0zł miesięcznie", missing: "Wpisz kwotę" });
  expect(readSub({ ...draft, name: " " }, data).missing).toBe("Wpisz nazwę");
  expect(readSub({ ...subDraftOf(list[0], data), amount: "53" }, data).effect).toBe("Razem 124,98\u00a0zł miesięcznie");
  // A paused one is outside of the sum
  expect(readSub({ ...subDraftOf(list[4], data), amount: "99" }, data).effect).toBe("Razem 114,98\u00a0zł miesięcznie");
});

it("does not break on a subscription without a price and a date", () => {
  const bare = sub({ price: null, anchor: null, next: null, days: null, soon: false });
  expect(subFacts(bare, data).map(([, value]) => value)).toEqual(["bez ceny", "bez daty", "Karta"]);
  expect(subsPageOf({ ...data, subs: { ...data.subs, subs: [bare] } }, null)).toMatchObject({ kinds: [], groups: [{ title: "Aktywne" }] });
  expect(subDraftOf(bare, data)).toMatchObject({ amount: "", next: null });
  // An invented date would become real payments
  expect(readSub({ ...subDraftOf(bare, data), amount: "9" }, data).missing).toBe("Wybierz datę");
});

it("keeps an archived account but names the one that is charged", () => {
  const archived = { ...data, accounts: data.accounts.map((account) => (account.id === "own" ? { ...account, archived: true } : account)) };
  const old = sub({ accountId: "own" });
  expect(subDraftOf(old, archived).accountId).toBe("own");
  expect(subFacts(old, archived).at(-1)).toEqual(["Konto", "Karta"]);
});

it("counts the days again in a copy from another day", () => {
  expect(dueFrom(list[0], "2026-11-18")).toMatchObject({ next: "2026-11-18", days: 0, soon: true });
  expect(dueFrom(list[0], "2026-11-19")).toMatchObject({ next: "2026-12-18", days: 29, soon: false });
});

it("finds subscriptions by a part of the name, without advice", () => {
  const found = subsPageOf(data, null, "GOO");
  expect(found.groups.flatMap(({ rows }) => rows.map((row) => row.sub.name))).toEqual(["Google One"]);
  expect(found.clouds).toBeNull();
  expect(subsPageOf(data, null, "xyz").groups).toEqual([]);
});

it("says when the calendar reminds", () => {
  expect(remindText(list[0], true, data)).toBe("18.11, w dniu płatności");
  expect(remindText(list[0], false, data)).toBe("tylko na liście subskrypcji");
  expect(remindText(list[0], true, { ...data, showRenewals: false })).toBe("odnowienia są teraz ukryte w Kalendarzu");
  expect(remindText(list[4], true, data)).toBe("wróci po wznowieniu");
});
