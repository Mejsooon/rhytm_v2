import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";

import { GET } from "./route";

const target = (query: string) => {
  const url = new URL(GET(new NextRequest(`http://localhost:3000/auth/confirm${query}`)).headers.get("location") ?? "");
  return url.origin + url.pathname + url.search;
};

// The route has no Supabase client: opening the link must not use up the token
describe("GET /auth/confirm", () => {
  it.each(["signup", "email", "recovery", "email_change"])("%s leads to the screen with the button", (type) => {
    expect(target(`?token_hash=a%26b&type=${type}`)).toBe(`http://localhost:3000/potwierdz?token_hash=a%26b&type=${type}`);
  });

  it("a missing token or an unknown type leads to \"Link wygasł\"", () => {
    expect(target("?type=signup")).toBe("http://localhost:3000/link-wygasl?type=signup");
    expect(target("?type=recovery")).toBe("http://localhost:3000/link-wygasl?type=recovery");
    expect(target("?token_hash=abc&type=https://zlosliwy.pl")).toBe("http://localhost:3000/link-wygasl?type=signup");
  });
});
