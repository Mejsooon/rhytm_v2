import { act, render, screen } from "@testing-library/react-native";
import { Text } from "react-native";

import { call, useTooOld } from "./call";

const fetchMock = jest.fn();
beforeEach(() => {
  fetchMock.mockReset();
  global.fetch = fetchMock;
});
const answer = (status: number, body: unknown) => fetchMock.mockResolvedValue(new Response(typeof body === "string" ? body : JSON.stringify(body), { status }));

test("sends the token, the version and the arguments, gives back the result", async () => {
  answer(200, { result: { ok: true } });
  expect(await call("token-1", "confirmStart", { isOldEnough: true, healthConsent: false })).toEqual({ ok: true, result: { ok: true } });
  const [url, init] = fetchMock.mock.calls[0];
  expect(url).toMatch(/\/api\/telefon$/);
  expect(init.headers).toMatchObject({ Authorization: "Bearer token-1", "x-rhytm-version": "0.1.0" });
  expect(JSON.parse(init.body)).toEqual({ name: "confirmStart", args: [{ isOldEnough: true, healthConsent: false }] });
});

test("passes on an address, a refusal, and a page that is not ours", async () => {
  answer(200, { redirect: "/dzis" });
  expect(await call("t", "accountState")).toEqual({ ok: true, redirect: "/dzis" });
  answer(403, { code: "start" });
  expect(await call("t", "accountState")).toEqual({ ok: false, code: "start" });
  answer(502, "<html>Bad gateway</html>");
  expect(await call("t", "accountState")).toEqual({ ok: false, code: "server" });
  answer(200, "<html>Wi-Fi login</html>");
  expect(await call("t", "accountState")).toEqual({ ok: false, code: "server" });
});

test("no connection is not a lost session", async () => {
  fetchMock.mockRejectedValue(new TypeError("Network request failed"));
  expect(await call("t", "accountState")).toEqual({ ok: false, code: "offline" });
});

test("a refused version reaches the screens that are already open", async () => {
  function Probe() {
    return <Text>{useTooOld() ? "too old" : "fine"}</Text>;
  }
  await render(<Probe />);
  expect(screen.getByText("fine")).toBeTruthy();
  answer(426, { code: "version" });
  await act(async () => void (await call("t", "accountState")));
  expect(screen.getByText("too old")).toBeTruthy();
});
