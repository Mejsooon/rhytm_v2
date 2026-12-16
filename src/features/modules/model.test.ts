import { expect, test } from "vitest";

import { hrefAllowed, moduleOfHref, withoutRemovedModules } from "./model";

test("adres wskazuje swój moduł, a podobny początek nazwy nie", () => {
  expect(moduleOfHref("/projekty/1?zadanie=2")).toBe("projekty");
  expect(moduleOfHref("/odzywianie?dodaj=1")).toBe("odzywianie");
  expect(moduleOfHref("/projektyx")).toBeNull();
  expect(moduleOfHref("/hasla")).toBeNull();
});

test("szukanie pomija moduły spoza konta i puste grupy", () => {
  const grupy = [
    { title: "Moduły", items: [{ href: "/nauka" }, { href: "/pieniadze/subskrypcje" }] },
    { title: "Podróże", items: [{ href: "/podroze/1" }] },
    { title: "Sport", items: [{ href: "/sport" }] },
  ];
  expect(withoutRemovedModules(grupy, ["nauka"])).toEqual([
    { title: "Moduły", items: [{ href: "/nauka" }] },
    { title: "Sport", items: [{ href: "/sport" }] },
  ]);
  expect(hrefAllowed("/kalendarz", [])).toBe(true);
});
