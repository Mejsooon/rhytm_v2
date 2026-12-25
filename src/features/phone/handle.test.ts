import { redirect } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

const { getUser, maybeSingle, createTokenClient } = vi.hoisted(() => ({ getUser: vi.fn(), maybeSingle: vi.fn(), createTokenClient: vi.fn() }));
vi.mock("@/lib/supabase/token-client", async (original) => ({ ...(await original<object>()), createTokenClient }));

import { SupabaseUnavailableError } from "@/lib/supabase/token-client";
import { handlePhone } from "./handle";

const run = vi.fn();
const FUNCTIONS = {
  save: { stages: ["active"] as const, args: z.tuple([z.strictObject({ id: z.string() })]), run },
  confirm: { stages: ["start"] as const, args: z.tuple([]), run },
};

const active = { onboarded_at: "2026-11-16T10:00:00Z", deletion_requested_at: null, age_confirmed_at: "2026-11-16T10:00:00Z" };
const profile = (more: object) => maybeSingle.mockResolvedValue({ data: { ...active, ...more }, error: null });

async function send(body: unknown, headers: Record<string, string> = { authorization: "Bearer token" }) {
  const response = await handlePhone(new Request("http://localhost/api/telefon", { method: "POST", headers, body: typeof body === "string" ? body : JSON.stringify(body) }), FUNCTIONS);
  return { status: response.status, body: await response.json() };
}
const save = { name: "save", args: [{ id: "a" }] };

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  createTokenClient.mockReturnValue({ auth: { getUser }, from: () => ({ select: () => ({ eq: () => ({ maybeSingle }) }) }) });
  getUser.mockResolvedValue({ data: { user: { id: "u1" } }, error: null });
  profile({});
  run.mockResolvedValue({ ok: true });
});

describe("/api/telefon", () => {
  it("runs a listed function and returns its result", async () => {
    expect(await send(save)).toEqual({ status: 200, body: { result: { ok: true } } });
    expect(run).toHaveBeenCalledWith([{ id: "a" }], expect.objectContaining({ userId: "u1", stage: "active" }));
  });

  it("a cookie without a token is not enough", async () => {
    expect(await send(save, { cookie: "sb-token=x" })).toEqual({ status: 401, body: { code: "session" } });
    expect(createTokenClient).not.toHaveBeenCalled();
  });

  it("a refused token ends the session, an outage does not, also in the middle of a function", async () => {
    getUser.mockResolvedValueOnce({ data: { user: null } });
    expect(await send(save)).toEqual({ status: 401, body: { code: "session" } });
    getUser.mockRejectedValueOnce(new SupabaseUnavailableError());
    expect(await send(save)).toEqual({ status: 503, body: { code: "unavailable" } });
    run.mockRejectedValue(new SupabaseUnavailableError());
    expect(await send(save)).toEqual({ status: 503, body: { code: "unavailable" } });
  });

  it("an unknown state of the account opens nothing", async () => {
    maybeSingle.mockResolvedValue({ data: null, error: { message: "timeout" } });
    expect(await send(save)).toEqual({ status: 503, body: { code: "unavailable" } });
  });

  it.each([
    [{ deletion_requested_at: "2026-11-24T10:00:00Z", age_confirmed_at: null }, "deleting"],
    [{ age_confirmed_at: null, onboarded_at: null }, "start"],
    [{ onboarded_at: null }, "onboarding"],
  ])("an account at %j gets the code of its stage", async (more, code) => {
    profile(more);
    expect(await send(save)).toEqual({ status: 403, body: { code } });
    expect(run).not.toHaveBeenCalled();
  });

  it("a function of the stage passes the gate, and only then", async () => {
    profile({ age_confirmed_at: null });
    expect((await send({ name: "confirm", args: [] })).status).toBe(200);
    profile({});
    expect(await send({ name: "confirm", args: [] })).toEqual({ status: 404, body: { code: "missing" } });
  });

  it.each(["constructor", "__proto__", "toString", "deleteEverything"])("does not run %s", async (name) => {
    expect(await send({ name, args: [] })).toEqual({ status: 404, body: { code: "missing" } });
  });

  it.each(["not json", {}, { name: "save" }, { name: "save", args: [] }, { name: "save", args: [{ id: 1 }] }, { name: "save", args: [{ id: "a", admin: true }] }, { name: "save", args: [{ id: "a" }, 1] }])(
    "refuses wrong arguments: %j",
    async (body) => {
      expect(await send(body)).toEqual({ status: 400, body: { code: "arguments" } });
      expect(run).not.toHaveBeenCalled();
    },
  );

  it("a redirect to sign-in is a lost session, any other one is an address for the phone", async () => {
    run.mockImplementation(async () => redirect("/logowanie"));
    expect(await send(save)).toEqual({ status: 401, body: { code: "session" } });
    run.mockImplementation(async () => redirect("/dzis?od=start;1"));
    expect(await send(save)).toEqual({ status: 200, body: { redirect: "/dzis?od=start;1" } });
    run.mockImplementation(async () => redirect("/logowanie?konto=usuniete"));
    expect(await send(save)).toEqual({ status: 200, body: { redirect: "/logowanie?konto=usuniete" } });
  });

  it("an error of the function does not leak its message", async () => {
    run.mockRejectedValue(new Error("secret note"));
    expect(await send(save)).toEqual({ status: 500, body: { code: "server" } });
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("secret note");
  });
});
