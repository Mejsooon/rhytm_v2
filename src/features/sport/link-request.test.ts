// @vitest-environment jsdom
import { beforeEach, expect, it } from "vitest";

import { askSport, takeSportAsk } from "./link-request";

beforeEach(() => sessionStorage.clear());

it("an address opened from outside is not a request", () => expect(takeSportAsk("usun:1")).toBe(false));

it("a request works once and only for its own action", () => {
  askSport("usun:1");
  expect(takeSportAsk("usun:1")).toBe(true);
  expect(takeSportAsk("usun:1")).toBe(false);
  askSport("usun:1");
  expect(takeSportAsk("usun:2")).toBe(false);
});
