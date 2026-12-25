import { useRef } from "react";

import type { PhoneSport } from "@/features/phone/contract";
import type { TemplateWithItems } from "@/features/sport/load-sport";
import type { SportItem } from "@/features/sport/model";

import { run } from "~/auth/session";
import { useToast } from "~/components/toast";
import { type Reply, useSend } from "~/data/use-send";

import { copyOf, isFull, templateDraft, type TemplateDraft, templateInput } from "./template-model";

type Limit = { data: PhoneSport; refresh: () => Promise<void>; flush: () => Promise<void>; onFull: () => void };

export function useTemplateActions({ data, refresh, flush, onFull }: Limit) {
  const toast = useToast();
  const isLimit = (result: Reply) => {
    const isOver = "limit" in result && result.limit === "templates";
    if (isOver) onFull();
    return isOver;
  };
  const { send, submit, undoing } = useSend(refresh, "Nie wiadomo, czy szablon się zapisał. Sprawdź w Szablonach.", isLimit);
  // What a draft was saved as: "Ponów" and a second "Gotowe" must not make another one
  const ids = useRef(new Map<string, string>());
  const saving = (draft: TemplateDraft) => async () => {
    const id = draft.id ?? ids.current.get(draft.key) ?? null;
    // One deleted a moment ago still takes a place
    if (!id) await flush();
    const answer = await run("saveTemplate", templateInput({ ...draft, id }, data));
    if (answer.ok && "result" in answer && answer.result.ok && answer.result.id) ids.current.set(draft.key, answer.result.id);
    return answer;
  };
  const undoOf = (id?: string) => id && (() => undoing(() => run("deleteTemplate", id)));
  return {
    save: (draft: TemplateDraft, onSaved: (id: string) => void, onFresh: () => void) => send(saving(draft), ({ id }) => id && onSaved(id), { once: !draft.id, waits: true, onFresh }),
    copy(template: TemplateWithItems) {
      if (isFull(data)) return onFull();
      void submit(saving(copyOf(templateDraft(template, data))), ({ id }) => toast(`Zduplikowano: ${template.name}`, undoOf(id) || undefined), { once: true });
    },
    saveFrom({ sessionId, title }: SportItem) {
      if (!sessionId) return;
      if (isFull(data)) return onFull();
      const name = title.slice(0, 60);
      void submit(
        async () => {
          await flush();
          return run("saveSessionAsTemplate", sessionId, name);
        },
        ({ id }) => toast(`Zapisano szablon: ${name}`, undoOf(id) || undefined),
        { once: true },
      );
    },
  };
}
export type TemplateActions = ReturnType<typeof useTemplateActions>;
