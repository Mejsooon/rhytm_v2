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
  const { submit, undoing } = useSend(refresh, "Nie wiadomo, czy szablon się zapisał. Sprawdź w Szablonach.", isLimit);
  const saving = (draft: TemplateDraft) => async () => {
    // One deleted a moment ago still takes a place
    if (!draft.id) await flush();
    return run("saveTemplate", templateInput(draft));
  };
  const undoOf = (id?: string) => id && (() => undoing(() => run("deleteTemplate", id)));
  return {
    save: (draft: TemplateDraft, onSaved: (id: string) => void, onFresh: () => void) => submit(saving(draft), ({ id }) => id && onSaved(id), { once: !draft.id, onFresh }),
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
