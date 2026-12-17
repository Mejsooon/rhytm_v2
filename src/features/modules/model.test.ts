import { expect, test } from "vitest";

import { hrefAllowed, moduleOfHref, withoutRemovedModules } from "./model";

test("an address points to its module, but a similar beginning of a name does not", () => {
  expect(moduleOfHref("/projekty/1?zadanie=2")).toBe("projekty");
  expect(moduleOfHref("/odzywianie?dodaj=1")).toBe("odzywianie");
  expect(moduleOfHref("/projektyx")).toBeNull();
  expect(moduleOfHref("/hasla")).toBeNull();
});

test("search skips modules that are not on the account and empty groups", () => {
  const groups = [
    { title: "Moduły", items: [{ href: "/nauka" }, { href: "/pieniadze/subskrypcje" }] },
    { title: "Podróże", items: [{ href: "/podroze/1" }] },
    { title: "Sport", items: [{ href: "/sport" }] },
  ];
  expect(withoutRemovedModules(groups, ["nauka"])).toEqual([
    { title: "Moduły", items: [{ href: "/nauka" }] },
    { title: "Sport", items: [{ href: "/sport" }] },
  ]);
  expect(hrefAllowed("/kalendarz", [])).toBe(true);
});
