import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

import { type DocBlock, refTracker } from "@/features/pages/doc-model";
import type { PhonePageView } from "@/features/phone/contract";

import { run } from "~/auth/session";
import { useToast } from "~/components/toast";
import { markChanged } from "~/data/freshness";
import type { Reply } from "~/data/use-send";
import { isOnline, onNetwork } from "~/data/network";
import { SAVE_ERROR } from "~/data/use-send";

const SAVE_DELAY = 600;

// The text of a page. One save at a time, each with everything changed so far and the version it was made from.
// `onRefused` returns true when it has already told the user.
export function usePageDoc({ page, doc, version }: PhonePageView, loadedAt: number, refresh: () => Promise<void>, onRefused: (result: Reply) => boolean) {
  const toast = useToast();
  // `at`: when it was saved; copies asked for before that come without it
  const [own, setOwn] = useState<{ doc: DocBlock[]; at: number } | null>(null);
  // For the life of the screen: a removal can be taken back also after the page was loaded again
  const [gone] = useState(() => new Set<string>());
  const [first] = useState(() => refTracker(doc, gone));
  // `unsure`: sent without an answer, so it goes again before the next one, because the database recognizes it
  const latest = useRef({ doc, version, track: first, unsure: null as DocBlock[] | null, isChanged: false });
  const saving = useRef<Promise<void> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const stopWaiting = useRef<(() => void) | null>(null);
  // While the editor is open, a copy loaded in the meantime does not count: a text made from the older one has to be
  // refused, not saved over what another device wrote
  const [isHeld, hold] = useState(false);
  // Counts texts another device won with
  const [lost, setLost] = useState(0);
  const isOwn = own !== null && loadedAt <= own.at;
  useEffect(() => {
    if (!isOwn && !isHeld && !saving.current) latest.current = { doc, version, track: refTracker(doc, gone), unsure: null, isChanged: false };
  }, [isOwn, isHeld, doc, version, gone]);

  // Nothing here changes between renders but refs, so an old "Ponów" works too
  const save = async (): Promise<void> => {
    const now = latest.current;
    while (now.unsure || now.isChanged) {
      const isRepeat = now.unsure !== null;
      const sent = now.unsure ?? now.doc;
      if (!isRepeat) now.isChanged = false;
      const { removed, restored } = isRepeat ? { removed: [], restored: [] } : now.track(sent);
      const answer = await run("savePageBody", page.id, sent, now.version, removed, restored);
      const result = answer.ok && "result" in answer ? answer.result : null;
      if (result?.ok) {
        now.version = result.version;
        now.unsure = null;
      } else if (isRepeat && result?.code) {
        // It was not saved then; what goes next will say why
        now.unsure = null;
        now.isChanged = true;
      } else if (result?.code) {
        // Changed on another device, which wins
        toast(result.message);
        now.isChanged = false;
        setOwn(null);
        setLost((n) => n + 1);
        // Before the winning copy comes, so that the next edit starts from it
        saving.current = null;
        return void refresh();
      } else {
        now.isChanged = true;
        if (!result || result.message === SAVE_ERROR) {
          now.unsure = sent;
          toast(SAVE_ERROR, () => void flush(), "Ponów");
          // Also after the screen is gone.
          // shortcut: the text waits in memory only, keep it on disk if texts get lost with a closed app
          stopWaiting.current ??= onNetwork(() => {
            if (!isOnline()) return;
            stopWaiting.current?.();
            stopWaiting.current = null;
            if (latest.current.isChanged) void flush();
          });
        } else if (!onRefused(result)) toast(result.message);
        return;
      }
    }
    setOwn({ doc: now.doc, at: Date.now() });
    markChanged();
  };
  const flush = (): Promise<void> => {
    clearTimeout(timer.current);
    saving.current ??= save().finally(() => {
      saving.current = null;
    });
    return saving.current;
  };
  const change = (next: DocBlock[], delay = SAVE_DELAY) => {
    const now = latest.current;
    now.doc = next;
    now.isChanged = true;
    // On every change: a database added and taken back in between goes to the trash too
    now.track(next);
    setOwn({ doc: next, at: Infinity });
    clearTimeout(timer.current);
    if (delay === 0) return void flush();
    timer.current = setTimeout(() => void flush(), delay);
  };

  const latestFlush = useRef(flush);
  useEffect(() => {
    latestFlush.current = flush;
  });
  const flushNow = useCallback(() => {
    if (latest.current.isChanged) void latestFlush.current();
  }, []);
  useEffect(() => {
    const app = AppState.addEventListener("change", (state) => state !== "active" && flushNow());
    return () => {
      app.remove();
      flushNow();
    };
  }, [flushNow]);

  // `current`: with changes the screen has not drawn yet
  return { doc: isOwn ? own.doc : doc, current: () => latest.current.doc, change, flush, hold, lost };
}
