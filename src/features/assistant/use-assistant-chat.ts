import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";

import type { IsoDate } from "@/components/controls/calendar-math";
import * as actions from "./actions";
import { createChat, NEW, NO_DRAFT, type ChatConversation, type ChatHost, type LoadedChat, type LoadedList } from "./chat-core";
import type { AssistantUsage, ConversationSummary } from "./load-conversations";
import type { SourceKey } from "./sources";

const idFromPath = (path: string) => /^\/rozmowy\/([^/]+)$/.exec(path)?.[1] ?? null;

// "missing" = no such conversation, null = it could not be read now
async function fetchConversation(id: string): Promise<LoadedChat | "missing" | null> {
  try {
    const response = await fetch(`/api/rozmowy/${id}`);
    if (response.status === 404) return "missing";
    return response.ok ? ((await response.json()) as LoadedChat) : null;
  } catch {
    return null;
  }
}

async function fetchList(): Promise<LoadedList | null> {
  try {
    const response = await fetch("/api/rozmowy");
    if (!response.ok) return null;
    const { conversations } = (await response.json()) as Pick<LoadedList, "conversations">;
    return { conversations, serverNow: Date.parse(response.headers.get("date") ?? "") || Date.now() };
  } catch {
    return null;
  }
}

// routed: the address shows the open conversation
const webHost = (refresh: () => void, routed: boolean): ChatHost => ({
  ask: (question) => fetch("/api/rozmowy", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(question) }),
  readConversation: fetchConversation,
  readList: fetchList,
  actions,
  showError: (message) => void toast.error(message),
  showNote: (message) => void toast(message),
  refresh,
  // Not the router: the answer has to survive the new address
  address: routed
    ? {
        read: () => window.location.pathname,
        push: (path) => window.history.pushState(null, "", path),
        replace: (path) => window.history.replaceState(null, "", path),
      }
    : null,
});

// The chat of one account: the list, the open conversation and at most one running answer. routed: needs the address
// /rozmowy or /rozmowy/<id>; otherwise (the "Zapytaj" bubble) the address is neither read nor changed.
export function useAssistantChat({
  conversations,
  usage,
  today,
  allowed,
  routed = true,
  onChange,
}: {
  conversations: ConversationSummary[];
  usage: AssistantUsage;
  // On the clock of the person
  today: IsoDate;
  allowed?: SourceKey[];
  routed?: boolean;
  onChange?: () => void;
}) {
  const path = usePathname();
  const pathId = routed ? idFromPath(path) : null;
  const { refresh } = useRouter();
  const [chat] = useState(() => createChat({ openId: pathId, entries: conversations, usage }, webHost(refresh, routed), today));
  const state = useSyncExternalStore(chat.subscribe, chat.getState, chat.getState);

  // Order matters: show() needs the visible screen and the current list
  useLayoutEffect(() => {
    chat.setVisible(true);
    return () => chat.setVisible(false);
  }, [chat]);
  useLayoutEffect(() => chat.sync(conversations, usage, pathId), [chat, conversations, usage, pathId]);
  useLayoutEffect(() => chat.setAccess(allowed), [chat, allowed]);
  useLayoutEffect(() => chat.setToday(today), [chat, today]);
  useLayoutEffect(() => chat.setOnChange(onChange), [chat, onChange]);
  // Unrouted, the conversation on screen is only what was opened in it, also when <Activity> shows it again
  useLayoutEffect(() => void (routed && chat.show(pathId)), [chat, pathId, routed]);
  useEffect(() => {
    window.addEventListener("focus", chat.refreshOpen);
    return () => window.removeEventListener("focus", chat.refreshOpen);
  }, [chat]);

  const { openId, newSources } = state;
  const key = openId ?? NEW;
  const draft = state.drafts[key] ?? NO_DRAFT;
  return {
    ...chat,
    openId,
    newSources,
    announcement: state.announcement,
    entries: state.entries,
    usage: state.usage,
    running: state.running,
    // null = a new conversation without a question, or one that is still loading
    conversation: (state.conversations[key] ?? null) as ChatConversation | null,
    loadFailed: key in state.failedLoads,
    draft,
  };
}
export type AssistantChat = ReturnType<typeof useAssistantChat>;
