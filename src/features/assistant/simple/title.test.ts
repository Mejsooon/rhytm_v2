import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { cleanTitle, nameConversation } = await import("./title");

const modelSaying = (text: string) =>
  new MockLanguageModelV4({
    doGenerate: async () => ({
      content: [{ type: "text", text }],
      finishReason: { unified: "stop", raw: undefined },
      usage: { inputTokens: { total: 1000, noCache: 1000, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 10, text: 10, reasoning: 0 } },
      warnings: [],
    }),
  });

describe("cleanTitle", () => {
  it("trims spaces, quotes and the final dot", () => {
    expect(cleanTitle('  „Przesunięcie biegu”. ')).toBe("Przesunięcie biegu");
    expect(cleanTitle('"Plan tygodnia"')).toBe("Plan tygodnia");
  });
  it("rejects an empty or too long title", () => {
    expect(cleanTitle(" \"\" ")).toBeNull();
    expect(cleanTitle("x".repeat(41))).toBeNull();
  });
});

describe("nameConversation", () => {
  it("returns the title and the cost by the price of Haiku", async () => {
    const named = await nameConversation({ question: "Przesuń bieg", answer: "Gotowe", model: modelSaying("Przesunięcie biegu") });
    expect(named?.title).toBe("Przesunięcie biegu");
    expect(named?.usd).toBeCloseTo((1000 * 0.1 + 10 * 0.5) / 1_000_000, 10);
  });
  it("turns thinking off and leaves room for the title", async () => {
    const model = modelSaying("Plan tygodnia");
    await nameConversation({ question: "a", answer: "b", model });
    expect(model.doGenerateCalls[0].providerOptions).toEqual({ anthropic: { thinking: { type: "disabled" } } });
    expect(model.doGenerateCalls[0].maxOutputTokens).toBe(60);
  });
  it("returns null when the model fails or says rubbish", async () => {
    const failing = new MockLanguageModelV4({ doGenerate: async () => { throw new Error("down"); } });
    expect(await nameConversation({ question: "a", answer: "b", model: failing })).toBeNull();
    expect(await nameConversation({ question: "a", answer: "b", model: modelSaying("") })).toBeNull();
  });
});
