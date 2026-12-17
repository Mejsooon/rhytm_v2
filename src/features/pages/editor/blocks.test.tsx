import { expect, it } from "vitest";

import { schema } from "./blocks";

it("pole wyboru przy zadaniu bierze nazwę z jego tekstu", () => {
  const { render } = schema.blockSpecs.checkListItem.implementation;
  const widok = render!.call({} as never, { id: "b1", type: "checkListItem", props: { checked: false } } as never, { isEditable: true } as never);
  widok.contentDOM!.textContent = "Kupić farbę";
  const strona = document.createElement("div");
  strona.append(widok.dom);
  document.body.append(strona);
  expect(strona.querySelector("input")).toHaveAccessibleName("Kupić farbę");
  strona.remove();
});
