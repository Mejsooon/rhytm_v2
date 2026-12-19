import { describe, expect, it, vi } from "vitest";

const { loadAccess } = vi.hoisted(() => ({ loadAccess: vi.fn() }));
vi.mock("./access", () => ({ loadAccess }));

import { loadChat } from "./load-chat";

describe("loadChat", () => {
  it("a database without the assistant means no assistant; any other error stays an error", async () => {
    loadAccess.mockRejectedValueOnce(new Error("Assistant access: 42703"));
    expect(await loadChat({} as never, "u1")).toBeNull();
    loadAccess.mockRejectedValueOnce(new Error("Assistant access: 57014"));
    await expect(loadChat({} as never, "u1")).rejects.toThrow("57014");
  });
});
