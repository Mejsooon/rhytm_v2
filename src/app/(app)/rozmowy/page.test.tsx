import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { loadChat, loadConversation } = vi.hoisted(() => ({ loadChat: vi.fn(), loadConversation: vi.fn() }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: vi.fn(),
}));
vi.mock("next/server", () => ({ connection: vi.fn(async () => {}) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) } }) }));
vi.mock("@/features/assistant/load-chat", () => ({ loadChat }));
vi.mock("@/features/assistant/load-conversations", () => ({ loadConversation }));
vi.mock("@/features/assistant/chat-screen", () => ({ ChatScreen: () => null, LoadedConversation: () => null }));

import ConversationPage from "./[id]/page";
import ChatLayout from "./layout";

// Both wrap their data in Suspense; call the inner server component directly
function renderInner(element: ReactElement) {
  const inner = (element as ReactElement<{ children: ReactElement<object> }>).props.children;
  return (inner.type as (props: object) => Promise<unknown>)(inner.props);
}
const page = () => renderInner(ConversationPage({ params: Promise.resolve({ id: "c1" }) }));

beforeEach(() => vi.clearAllMocks());

describe("/rozmowy", () => {
  it("an account without the assistant → notFound()", async () => {
    loadChat.mockResolvedValue(null);
    await expect(renderInner(ChatLayout({ children: null }))).rejects.toThrow("NEXT_NOT_FOUND");
    loadChat.mockResolvedValue({});
    await expect(renderInner(ChatLayout({ children: null }))).resolves.toBeTruthy();
  });

  it("an unknown or foreign conversation → notFound()", async () => {
    loadConversation.mockResolvedValue(null);
    await expect(page()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(loadConversation).toHaveBeenCalledWith(expect.anything(), "u1", "c1");
    loadConversation.mockResolvedValue({ id: "c1" });
    await expect(page()).resolves.toBeTruthy();
  });
});
