import { todayIso } from "@/components/controls/calendar-math";
import type { Category, Entry, PasswordsData } from "@/features/passwords/model";
import type { PhoneFunctions } from "@/features/phone/contract";

import { run } from "~/auth/session";
import { useToast } from "~/components/toast";
import { useSend } from "~/data/use-send";
import { useSettle } from "~/data/use-settle";
import { encrypt, logAccess, onStaleVault, saveDraft } from "~/vault/vault";

import type { EntryDraft } from "./entry-sheets";
import { nameOf, passwordsText } from "./model";

type Values = Parameters<PhoneFunctions["updatePassword"]>[1];

// What a save sends and what "Cofnij" brings back. Only ciphertexts leave here, because the message with "Cofnij" stays
// on the screen after a lock. For the same reason the forms save without "Ponów", which would also bring back what was
// typed before a later change.
async function changesOf(draft: EntryDraft, { fields, categories, defaultCategoryId, timezone }: PasswordsData): Promise<{ values: Values; previous: Values; isNewPassword: boolean }> {
  const { entry, stored } = draft;
  const values: Values = {};
  const previous: Values = {};
  for (const key of ["service", "login", "url"] as const) {
    const text = draft[key].trim();
    if (entry && (draft[key] === entry[key] || text === entry[key])) continue;
    values[fields[key]] = text;
    previous[fields[key]] = entry?.[key];
  }
  // One added in the form may have been taken back since
  const categoryId = categories.some(({ id }) => id === draft.categoryId) ? draft.categoryId : defaultCategoryId;
  if (categoryId !== entry?.categoryId) {
    values[fields.category] = categoryId;
    previous[fields.category] = entry?.categoryId;
  }
  if (draft.tfa !== entry?.tfa) {
    values[fields.tfa] = draft.tfa;
    previous[fields.tfa] = entry?.tfa;
  }
  const isNewPassword = draft.password !== (stored.password ?? "");
  if (isNewPassword) {
    values[fields.password] = await encrypt(draft.password);
    values[fields.changed] = todayIso(timezone);
    // The server does not take back a value that is not a ciphertext
    if (entry && entry.password !== "broken") {
      previous[fields.password] = entry.password;
      previous[fields.changed] = entry.changed;
    }
  }
  if (!entry || draft.note !== (stored.note ?? "")) {
    values[fields.note] = draft.note === "" ? null : await encrypt(draft.note);
    if (entry && entry.note !== "broken") previous[fields.note] = entry.note;
  }
  return { values, previous, isNewPassword };
}

export function usePasswordActions(data: PasswordsData, refresh: () => Promise<void>, onFull: () => void) {
  const toast = useToast();
  const { submit, send } = useSend(refresh, "Nie wiadomo, czy to się zapisało. Sprawdź w Hasłach.", (result) => {
    if ("code" in result && result.code === "stale_generation") {
      onStaleVault();
      toast("Sejf zmienił się na innym urządzeniu. Odblokuj go ponownie.");
      return true;
    }
    if (!("limit" in result) || !result.limit) return false;
    onFull();
    return true;
  });
  const { settle, whenFresh } = useSettle();
  const undoing: ReturnType<typeof useSend>["undoing"] = (ask, onUndone) => void settle(send(ask, onUndone, { waits: true }));

  const update = async (entry: Entry, { values, previous, isNewPassword }: Awaited<ReturnType<typeof changesOf>>, text: string, onSaved: () => void) =>
    settle(
      submit(
        () => run("updatePassword", entry.id, values, { expected: entry.version, strict: true }),
        ({ updatedAt }) => {
          void saveDraft(null);
          if (isNewPassword) logAccess(entry.id, "changed");
          toast(text, () => undoing(() => run("updatePassword", entry.id, previous, { expected: updatedAt, strict: true })));
        },
        { noRetry: true, onFresh: onSaved },
      ),
    );

  const locked = () => {
    toast("Nie zapisano. Sejf musi być odblokowany.");
    return false;
  };

  return {
    whenFresh,
    // Both forms: whether it was saved
    save: async (draft: EntryDraft, onSaved: () => void): Promise<boolean> => {
      const { entry } = draft;
      const changes = await changesOf(draft, data).catch(() => null);
      if (!changes) return locked();
      const name = nameOf({ service: draft.service });
      if (entry && Object.keys(changes.values).length === 0) {
        onSaved();
        return true;
      }
      if (entry) return update(entry, changes, `Zapisano: ${name}`, onSaved);
      return settle(
        submit(
          () => run("addPassword", data.blockId, changes.values, { strict: true }),
          ({ row }) => {
            void saveDraft(null);
            const { id, updatedAt } = row;
            toast(`Dodano: ${name}`, updatedAt ? () => undoing(() => run("deletePassword", id, updatedAt)) : undefined);
          },
          { once: true, noRetry: true, onFresh: onSaved },
        ),
      );
    },
    savePassword: async (entry: Entry, password: string, onSaved: () => void): Promise<boolean> => {
      const { fields, timezone } = data;
      const secret = await encrypt(password).catch(() => null);
      if (!secret) return locked();
      const values = { [fields.password]: secret, [fields.changed]: todayIso(timezone) };
      const previous = entry.password === "broken" ? {} : { [fields.password]: entry.password, [fields.changed]: entry.changed };
      return update(entry, { values, previous, isNewPassword: true }, `Nowe hasło zapisane: ${nameOf(entry)}`, onSaved);
    },
    remove: (entry: Entry, onRemoved: () => void) =>
      settle(
        submit(
          () => run("deletePassword", entry.id, entry.version),
          ({ updatedAt }) => {
            onRemoved();
            toast(`Przeniesiono do Kosza: ${nameOf(entry)}`, () => undoing(() => run("restorePassword", entry.id, updatedAt)));
          },
        ),
      ),
    addCategory: (name: string, onSaved: (id: string) => void) =>
      settle(
        submit(
          () => run("savePasswordCategory", { id: null, name }),
          ({ id }) => {
            if (id) onSaved(id);
            toast(`Nowa kategoria: ${name}`, id ? () => undoing(() => run("deletePasswordCategory", id, null)) : undefined);
          },
          { once: true },
        ),
      ),
    renameCategory: ({ id }: Category, name: string, onSaved: () => void) =>
      settle(
        submit(
          () => run("savePasswordCategory", { id, name }),
          ({ before }) => {
            onSaved();
            toast(`Zapisano: ${name}`, before && (() => undoing(() => run("savePasswordCategory", before))));
          },
        ),
      ),
    // `to`: where its passwords go; null when it has none
    removeCategory: (category: Category, to: Category | null, count: number, onRemoved: () => void) =>
      settle(
        submit(
          () => run("deletePasswordCategory", category.id, to?.id ?? null),
          ({ undo }) => {
            onRemoved();
            toast(to ? `${passwordsText(count)} w kategorii ${to.name}` : `Usunięto: ${category.name}`, undo === undefined ? undefined : () => undoing(() => run("undoDeletePasswordCategory", undo)));
          },
        ),
      ),
  };
}
export type PasswordActions = ReturnType<typeof usePasswordActions>;
