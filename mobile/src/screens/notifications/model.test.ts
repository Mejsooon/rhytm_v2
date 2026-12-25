import { targetOf } from "./model";

const ID = "3f2b8c1e-0a4d-4c55-9d0a-6f1f2a7b9c10";

it.each([
  ["/pieniadze", { month: null }],
  ["/pieniadze?miesiac=2026-10", { month: "2026-10" }],
  ["/pieniadze?miesiac=2026-13", { month: null }],
  ["/pieniadze/subskrypcje", { path: "/moduly/pieniadze/subskrypcje" }],
  [`/sport/szablony/${ID}`, { path: `/moduly/sport/szablony/${ID}` }],
  [`/sport/cwiczenia/${ID}`, { path: `/moduly/sport/cwiczenia/${ID}` }],
  [`/sport/trening/${ID}`, { workout: `s:${ID}` }],
  ["/nauka", { path: "/moduly/nauka" }],
  ["/nauka/kursy", { path: "/moduly/nauka/kursy" }],
  [`/nauka/kursy?kurs=${ID}`, { path: `/moduly/nauka/kurs/${ID}` }],
  ["/odzywianie/plan?tydzien=1", { planWeek: 1 }],
  ["/odzywianie/plan", { path: "/moduly/odzywianie/plan" }],
  ["/odzywianie/przepisy", { path: "/moduly/odzywianie/przepisy" }],
  [`/odzywianie/przepisy?przepis=${ID}`, { path: `/moduly/odzywianie/przepis/${ID}` }],
  ["/podroze", { path: "/moduly/podroze" }],
  [`/podroze/${ID}`, { path: `/moduly/podroze/wyjazd/${ID}` }],
  ["/rozmowy", { conversation: null }],
  [`/rozmowy/${ID}`, { conversation: ID }],
  ["/ustawienia/kosz", { path: "/moduly/kosz" }],
  ["/ustawienia/asystent", { path: "/moduly/ustawienia/asystent" }],
  ["/ustawienia/kalendarz", { path: "/moduly/ustawienia/kategorie" }],
  ["/ustawienia/konto", { path: "/moduly/ustawienia" }],
  ["/sport/szablony", { path: "/moduly/sport/szablony" }],
  ["/projekty", { path: "/moduly/projekty" }],
  [`/projekty/${ID}`, { path: `/moduly/projekty/projekt/${ID}` }],
])("opens %s", (url, target) => {
  expect(targetOf({ url }, null)).toEqual(target);
});
