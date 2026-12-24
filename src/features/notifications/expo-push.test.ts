import { afterEach, expect, it, vi } from "vitest";

import { sendToPhones } from "./expo-push";

afterEach(() => vi.unstubAllGlobals());

const push = (endpoint: string) => ({ endpoint, kind: "ask", title: "Jak poszło: Bieg?", body: "18:00–19:00", tag: "ask-1", url: "/dzis" });

it("a token of another app is removed and does not stop the others", async () => {
  const [ours, foreign] = ["ExponentPushToken[ours]", "ExponentPushToken[foreign]"];
  const fetch = vi.fn(async (_url: string, init: { body: string }) => {
    const tokens = (JSON.parse(init.body) as { to: string }[]).map(({ to }) => to);
    return tokens.includes(foreign)
      ? Response.json({ errors: [{ code: "PUSH_TOO_MANY_EXPERIENCE_IDS", details: { "@rhytm/rhytm": [ours], "@someone/app": [foreign] } }] }, { status: 400 })
      : Response.json({ data: tokens.map(() => ({ status: "ok" })) });
  });
  vi.stubGlobal("fetch", fetch);
  expect(await sendToPhones([push(foreign), push(ours)])).toEqual({ sent: 1, failed: 1, expired: [foreign] });
  expect(fetch).toHaveBeenCalledTimes(2);
});
