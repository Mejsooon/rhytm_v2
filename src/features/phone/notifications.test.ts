import { expect, it, vi } from "vitest";

const entries = vi.hoisted(() => vi.fn());
vi.mock("@/features/calendar/load-calendar", () => ({ loadCalendarProfile: async () => ({ timezone: "Europe/Warsaw", clock: "24" }) }));
vi.mock("@/features/notifications/load-inbox", () => ({ loadNotifications: entries }));

import { loadPhoneNotifications } from "./notifications";

const BLOCK = "8f0c1d52-5b0e-4a39-9a52-0f7a3f1f2a11";
const entry = (kind: string, ref: string) => ({ id: ref, kind, ref, title: "T", body: "B", url: "/dzis", created_at: "2026-11-17T16:00:00Z", read_at: null });

it("a question says which block it is about, and nothing else does", async () => {
  entries.mockResolvedValue([entry("ask", `${BLOCK}:2026-11-17`), entry("ask", "something else"), entry("risk", `${BLOCK}:2026-11-17`)]);
  const { items } = await loadPhoneNotifications({} as never, "u1");
  expect(items.map(({ block }) => block)).toEqual([{ blockId: BLOCK, date: "2026-11-17" }, null, null]);
  expect(items[0]).toMatchObject({ isRead: false, createdAt: "2026-11-17T16:00:00Z" });
});
