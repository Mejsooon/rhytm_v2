import { targetOf } from "./model";

const ID = "3f2b8c1e-0a4d-4c55-9d0a-6f1f2a7b9c10";

it.each([
  ["/pieniadze", { path: "/moduly/pieniadze" }],
  ["/pieniadze?miesiac=2026-10", { month: "2026-10" }],
  ["/pieniadze?miesiac=2026-13", { path: "/moduly/pieniadze" }],
  ["/pieniadze/subskrypcje", { later: "Subskrypcje" }],
  [`/sport/szablony/${ID}`, { path: `/moduly/sport/szablony/${ID}` }],
  [`/sport/cwiczenia/${ID}`, { path: `/moduly/sport/cwiczenia/${ID}` }],
  [`/sport/trening/${ID}`, { workout: `s:${ID}` }],
])("opens %s", (url, target) => {
  expect(targetOf({ url }, null)).toEqual(target);
});
