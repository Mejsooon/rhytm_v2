// The conversations of the signed-in account. They live outside the screen, because an answer goes on after it is closed.
import { CryptoDigestAlgorithm, digestStringAsync } from "expo-crypto";
import { useEffect, useSyncExternalStore } from "react";
import { AppState } from "react-native";

import type { ChangeResult } from "@/features/assistant/changes/change-actions";
import { type ChatHost, createChat, type LoadedChat, type LoadedList } from "@/features/assistant/chat-core";
import type { PhoneAssistant, PhoneFunctions } from "@/features/phone/contract";

import { accountOwner, currentAccount, request, run } from "~/auth/session";
import { storage } from "~/auth/storage";
import { useToast } from "~/components/toast";
import { markChanged } from "~/data/freshness";
import { isOnline, onNetwork } from "~/data/network";
import { forgetScreen } from "~/data/screens";

const PATH = "/api/rozmowy";
const NEEDS_INTERNET = "Do tego potrzebujesz internetu.";

// The name starts like those of the screens, so it is removed with them
const COPIES = "screen-chat-";
const fileOf = async (owner: string, id: string) => `${COPIES}${await digestStringAsync(CryptoDigestAlgorithm.SHA256, JSON.stringify([owner, "chat", id]))}`;

type Screen = { toast: (message: string) => void; refresh: () => void };

function open(owner: string, { conversations, usage, clock }: PhoneAssistant, loadedAt: number) {
  let screen: Screen = { toast: () => {}, refresh: () => {} };
  const isOwner = () => accountOwner(currentAccount()) === owner;
  const toast = (message: string) => void (isOwner() && screen.toast(message));
  const act =
    <Name extends keyof PhoneFunctions>(name: Name) =>
    async (...args: Parameters<PhoneFunctions[Name]>): Promise<ReturnType<PhoneFunctions[Name]> | { ok: false; message: string }> => {
      if (!isOnline()) return { ok: false, message: NEEDS_INTERNET };
      const answer = await run(name, ...args);
      if (!answer.ok || !("result" in answer)) throw new Error("No reply");
      return answer.result;
    };

  async function readCopy(id: string): Promise<LoadedChat | null> {
    if (isOnline() || chat.getState().conversations[id]) return null;
    const saved = await storage.getItem(await fileOf(owner, id)).catch(() => null);
    return saved ? { conversation: JSON.parse(saved) as LoadedChat["conversation"], usage: chat.getState().usage } : null;
  }

  const host: ChatHost = {
    ask: (question) => request(PATH, question),
    readConversation: async (id) => {
      try {
        const response = await request(`${PATH}/${id}`);
        if (response.status === 404) return "missing";
        if (!response.ok) return null;
        const loaded = (await response.json()) as LoadedChat;
        // An unfinished answer would look as if it were still being written
        if (isOwner() && loaded.conversation.messages.at(-1)?.status !== "pending") await storage.setItem(await fileOf(owner, id), JSON.stringify(loaded.conversation)).catch(() => {});
        return loaded;
      } catch {
        return readCopy(id);
      }
    },
    readList: async () => {
      try {
        const response = await request(PATH);
        if (!response.ok) return null;
        const { conversations } = (await response.json()) as Pick<LoadedList, "conversations">;
        return { conversations, serverNow: Date.parse(response.headers.get("date") ?? "") || Date.now() };
      } catch {
        return null;
      }
    },
    actions: {
      deleteConversation: async (id) => {
        const result = await act("deleteConversation")(id);
        if (result.ok) {
          await Promise.allSettled([fileOf(owner, id).then(storage.removeItem), forgetScreen("assistant")]);
          screen.refresh();
        }
        return result;
      },
      openConversation: act("openConversation"),
      rateAnswer: act("rateAnswer"),
      setConversationSources: act("setConversationSources"),
      stopAnswer: act("stopAnswer"),
      setReturn: act("setReturn"),
      dropReturn: act("dropReturn"),
      waitForData: act("waitForData"),
      forgetMemory: act("forgetMemory"),
    },
    keepsDrafts: true,
    showError: toast,
    showNote: toast,
    refresh: () => {
      markChanged();
      screen.refresh();
    },
    address: null,
  };
  const chat = createChat({ openId: null, entries: conversations, usage }, host, clock.today);

  // A copy of the list asked for before the last change here would take that change back
  let touchedAt = loadedAt;
  let seenAt = loadedAt;
  let isSyncing = false;
  let last = chat.getState();
  // Another conversation is on the screen. A new one that gets its id is still the same.
  let view = 0;
  chat.subscribe(() => {
    const next = chat.getState();
    if (!isSyncing && (next.entries !== last.entries || next.usage !== last.usage)) touchedAt = Date.now();
    if (next.openId !== last.openId && !(last.openId === null && next.openId === next.running?.conversationId)) view += 1;
    const isFinished = last.running !== null && next.running === null;
    last = next;
    // After what the answer still changes in the same moment
    if (isFinished) setTimeout(() => screen.refresh(), 500);
  });

  return {
    chat,
    owner,
    viewOf: () => view,
    attach: (next: Screen) => {
      screen = next;
    },
    sync: (data: PhoneAssistant, at: number) => {
      const isNew = at > seenAt;
      seenAt = Math.max(seenAt, at);
      // The answer refreshes the list when it ends
      if (last.running) return;
      if (at < touchedAt) return void (isNew && screen.refresh());
      touchedAt = at;
      isSyncing = true;
      chat.sync(data.conversations, data.usage, chat.getState().openId);
      isSyncing = false;
    },
  };
}
type Session = ReturnType<typeof open>;

let session: Session | null = null;
export const forgetChat = () => {
  session = null;
};

// With their copies on this phone, after they are deleted on the server
export async function forgetChats() {
  forgetChat();
  await Promise.allSettled([storage.removeAll(COPIES), forgetScreen("assistant")]);
}

function sessionOf(data: PhoneAssistant, loadedAt: number): Session {
  const owner = accountOwner(currentAccount()) ?? "";
  if (session?.owner !== owner) session = open(owner, data, loadedAt);
  return session;
}

export function useChat(data: PhoneAssistant, loadedAt: number, refresh: () => Promise<void>) {
  const { chat, viewOf, attach, sync } = sessionOf(data, loadedAt);
  const toast = useToast();
  const state = useSyncExternalStore(chat.subscribe, chat.getState, chat.getState);
  useEffect(() => {
    attach({ toast, refresh: () => void refresh() });
    chat.setAccess(data.access.sources);
    chat.setToday(data.clock.today);
    sync(data, loadedAt);
  }, [chat, attach, sync, toast, refresh, data, loadedAt]);
  useEffect(() => {
    chat.setVisible(true);
    chat.refreshOpen();
    const stop = onNetwork(() => void (isOnline() && chat.refreshOpen()));
    const app = AppState.addEventListener("change", (state) => void (state === "active" && chat.refreshOpen()));
    return () => {
      stop();
      app.remove();
      chat.setVisible(false);
    };
  }, [chat]);
  return { chat, state, view: viewOf() };
}
export type Chat = ReturnType<typeof useChat>["chat"];

type CardAction = "applyChange" | "applyFill" | "applyMenu" | "applyPlan" | "declineChange" | "redoChange" | "undoChange" | "chooseChange" | "refreshChange";
// null = no reply, so nobody knows what happened
export async function changeCard<Name extends CardAction>(name: Name, ...args: Parameters<PhoneFunctions[Name]>): Promise<ChangeResult | null> {
  if (!isOnline()) return { ok: false, message: NEEDS_INTERNET, change: null };
  const answer = await run(name, ...args);
  return answer.ok && "result" in answer ? (answer.result as ChangeResult) : null;
}
