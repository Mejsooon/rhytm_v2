import { expect, it } from "vitest";

import { schema } from "./blocks";

it("the checkbox of a task takes its name from the task text", () => {
  const { render } = schema.blockSpecs.checkListItem.implementation;
  const view = render!.call({} as never, { id: "b1", type: "checkListItem", props: { checked: false } } as never, { isEditable: true } as never);
  view.contentDOM!.textContent = "Kupić farbę";
  const container = document.createElement("div");
  container.append(view.dom);
  document.body.append(container);
  expect(container.querySelector("input")).toHaveAccessibleName("Kupić farbę");
  container.remove();
});
