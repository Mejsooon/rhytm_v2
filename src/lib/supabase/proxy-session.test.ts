import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Captures the cookies options passed to createServerClient, to call setAll the way the library does
type CookieOptions = {
  setAll: (
    c: { name: string; value: string; options: Record<string, unknown> }[],
    h: Record<string, string>,
  ) => void;
};
const { state, getUser } = vi.hoisted(() => ({
  state: {
    cookies: null as CookieOptions | null,
    global: undefined as unknown,
    onGetUser: (() => {}) as () => void,
  },
  getUser: vi.fn(),
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: (
    _url: string,
    _key: string,
    options: { cookies: CookieOptions; global?: unknown },
  ) => {
    state.cookies = options.cookies;
    state.global = options.global;
    return { auth: { getUser } };
  },
}));

import { updateSession } from "./proxy-session";

const SUPABASE_HEADERS = {
  "Cache-Control": "private, no-cache, no-store, must-revalidate, max-age=0",
  Expires: "0",
  Pragma: "no-cache",
};

describe("updateSession", () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "http://localhost:54321";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "klucz";
    getUser.mockImplementation(async () => {
      state.onGetUser();
      return { data: { user: { id: "u1" } } };
    });
  });

  it("the browser's User-Agent reaches the client (GoTrue saves it in the session on a token refresh)", async () => {
    state.onGetUser = () => {};
    await updateSession(
      new NextRequest("http://localhost:3000/dzis", {
        headers: { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) Chrome/130.0" },
      }),
    );
    expect(state.global).toEqual({
      headers: { "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) Chrome/130.0" },
    });
  });

  it("without a user-agent header the client headers are not overridden", async () => {
    state.onGetUser = () => {};
    await updateSession(new NextRequest("http://localhost:3000/dzis"));
    expect(state.global).toBeUndefined();
  });

  it("headers passed to setAll (Cache-Control, Expires, Pragma) go on the response with the cookies", async () => {
    state.onGetUser = () =>
      state.cookies!.setAll(
        [{ name: "sb-token", value: "nowy", options: { path: "/" } }],
        SUPABASE_HEADERS,
      );
    const { response } = await updateSession(
      new NextRequest("http://localhost:3000/dzis"),
    );
    expect(response.cookies.get("sb-token")?.value).toBe("nowy");
    expect(response.headers.get("cache-control")).toBe(
      SUPABASE_HEADERS["Cache-Control"],
    );
    expect(response.headers.get("expires")).toBe("0");
    expect(response.headers.get("pragma")).toBe("no-cache");
  });

  it("a second setAll call (with empty headers) keeps the headers from the first", async () => {
    state.onGetUser = () => {
      state.cookies!.setAll(
        [{ name: "a", value: "1", options: {} }],
        SUPABASE_HEADERS,
      );
      state.cookies!.setAll([{ name: "b", value: "2", options: {} }], {});
    };
    const { response } = await updateSession(
      new NextRequest("http://localhost:3000/dzis"),
    );
    expect(response.cookies.get("b")?.value).toBe("2");
    expect(response.headers.get("cache-control")).toBe(
      SUPABASE_HEADERS["Cache-Control"],
    );
  });

  it("without a cookie write the response gets no no-cache headers", async () => {
    state.onGetUser = () => {};
    const { response } = await updateSession(
      new NextRequest("http://localhost:3000/dzis"),
    );
    expect(response.headers.get("cache-control")).toBeNull();
  });
});
