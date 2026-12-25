import { money } from "./sample-money";
import { accountDraft, categoryDraft, moveTargets, readAccount, readCategory } from "./setup-model";

const [food, fixed, fun, trip] = money.categories;
const card = money.accounts[1];
const NOW = "2026-11";

it("gives a new category the first free color", () => {
  expect(categoryDraft(null, money).color).toBe("#2643a8");
});

it("checks the name and the limit of a category", () => {
  const draft = { ...categoryDraft(null, money), name: " Zwierzęta ", limit: "120,40" };
  expect(readCategory(draft, money, NOW)).toMatchObject({ canSave: true, error: null, input: { name: "Zwierzęta", limit: 12_000 } });
  expect(readCategory({ ...draft, limit: "" }, money, NOW)).toMatchObject({ canSave: true, input: { limit: null } });
  for (const limit of ["9", "abc", "0"]) expect(readCategory({ ...draft, limit }, money, NOW)).toMatchObject({ canSave: false, error: "Podaj kwotę od 10 zł albo zostaw puste." });
  expect(readCategory({ ...draft, name: "rozrywka" }, money, NOW)).toMatchObject({ canSave: false, error: "Taka kategoria już jest." });
  expect(readCategory({ ...draft, name: "" }, money, NOW).canSave).toBe(false);
});

it("edits the limit of the current month, not of the one on the screen", () => {
  const data = { ...money, limits: [...money.limits, { categoryId: "food", month: "2026-11", amount: 130_000 }] };
  expect(categoryDraft(food, data).limit).toBe("1\u00a0300");
  expect(readCategory(categoryDraft(food, data), data, "2026-10")).toMatchObject({ canSave: true, count: 3, hint: expect.stringContaining("Zmiana działa od listopada.") });
});

it("never sends a limit of trips", () => {
  expect(readCategory({ ...categoryDraft(trip, money), limit: "500" }, money, NOW)).toMatchObject({ hasLimit: false, input: { limit: null } });
  expect(readCategory(categoryDraft(fixed, money), money, NOW).placeholder).toBe("liczony z odnowień");
});

it("moves transactions only to categories one can choose", () => {
  expect(moveTargets(money, fun.id).map(({ id }) => id)).toEqual(["food", "misc"]);
});

it("sends a balance only when it changed", () => {
  const draft = accountDraft(card, money);
  expect(readAccount(draft, money)).toMatchObject({ canSave: true, difference: null, input: { balance: null, startDate: null, isDefault: true } });
  expect(readAccount({ ...draft, balance: "400" }, money)).toMatchObject({ difference: "+76,35\u00a0zł", input: { balance: 40_000, startDate: null } });
  expect(readAccount({ ...draft, balance: "-12,50" }, money).input.balance).toBe(-1250);
  expect(readAccount({ ...draft, balance: "" }, money)).toMatchObject({ canSave: false, isWrong: true });
});

it("starts a balance on the chosen day and lets it wait", () => {
  const draft = { ...accountDraft(null, money), name: "Gotówka" };
  expect(readAccount(draft, money)).toMatchObject({ canSave: true, canRemove: false, input: { balance: null, startDate: null } });
  expect(readAccount({ ...draft, balance: "150" }, money).input).toMatchObject({ balance: 15_000, startDate: "2026-11-17" });
  expect(readAccount({ ...draft, balance: "150", day: "2026-11-05" }, money).input.startDate).toBe("2026-11-05");
  expect(readAccount({ ...draft, name: "karta" }, money)).toMatchObject({ canSave: false, hint: "Masz już konto o tej nazwie." });
});

it("keeps the last account", () => {
  const only = { ...money, accounts: money.accounts.map((account) => ({ ...account, archived: account.id !== "card" })) };
  expect(readAccount(accountDraft(card, only), only).canRemove).toBe(false);
  expect(readAccount(accountDraft(card, money), money).canRemove).toBe(true);
});
