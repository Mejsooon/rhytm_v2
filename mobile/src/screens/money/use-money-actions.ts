import { type Account, type Category, formatMoney, type MoneyData, type Tx } from "@/features/money/model";
import type { SubInput } from "@/features/money/subscription-actions";
import type { Subscription } from "@/features/money/subscriptions";
import type { Json } from "@/types/database";

import { run } from "~/auth/session";
import { useToast } from "~/components/toast";
import { useSend } from "~/data/use-send";

import type { ReadTx, TxDraft } from "./form-model";
import { type ChosenRow, type ReadSubs, savedText } from "./import-model";
import { monthOf, monthWord, txRow } from "./model";
import type { ReadAccount, ReadCategory } from "./setup-model";

const KINDS = { expense: "Wydatek", income: "Przychód", transfer: "Przelew" } as const;

// `month`: the one on the screen. `onFull`: the plan has no more places; false when it could not say so.
export function useMoneyActions(data: MoneyData, month: string, refresh: () => Promise<void>, onFull: () => boolean) {
  const toast = useToast();
  const { submit, undoing } = useSend(refresh, "Nie wiadomo, czy to się zapisało. Sprawdź na liście.", (result) => "limit" in result && onFull());
  const discard = (id?: string) => (id ? () => undoing(() => run("discardTransaction", id)) : undefined);

  const undoer = (name: "undoAccount" | "undoMoneyCategory", undo: Json | undefined) => (undo ? () => undoing(() => run(name, undo)) : undefined);

  return {
    save({ edit }: TxDraft, { cents, input }: ReadTx, onSaved: () => void) {
      if (edit)
        return submit(
          () => run("updateTransaction", edit.id, input),
          ({ before }) => {
            toast("Zapisano zmiany", before && (() => undoing(() => run("updateTransaction", edit.id, before))));
          },
          { onFresh: onSaved },
        );
      const where = monthOf(input.date) === month ? "" : `, ${monthWord(input.date)}`;
      return submit(
        () => run("addTransaction", input),
        ({ id }) => {
          onSaved();
          toast(`${KINDS[input.kind]} ${formatMoney(cents, data.currency)}${input.kind === "transfer" ? "" : `: ${input.description}`}${where}`, discard(id));
        },
        { once: true },
      );
    },
    remove: (tx: Tx, onSaved: () => void) =>
      submit(
        () => run("deleteTransactions", [tx.id]),
        () => {
          toast(tx.kind === "correction" ? "Usunięto korektę" : `Usunięto: ${txRow(tx, data).title}${tx.bookingId ? ". W wyjeździe znów do opłacenia." : ""}`, () => undoing(() => run("restoreTransactions", [tx.id])));
        },
        { onFresh: onSaved },
      ),
    repeat: (tx: Tx, onSaved: () => void) =>
      submit(
        () => run("duplicateTransaction", tx.id),
        ({ id }) => {
          onSaved();
          toast(`Powtórzono dziś: ${txRow(tx, data).title}`, discard(id));
        },
        { once: true },
      ),
    // `onSaved` gets its id once the new copy is here, so a form can choose it
    saveCategory({ input }: ReadCategory, onSaved: (id: string) => void) {
      let id = input.id;
      return submit(
        () => run("saveMoneyCategory", input),
        (result) => {
          id ??= result.id;
          toast(`${input.id ? "Zapisano" : "Dodano kategorię"}: ${input.name}`, undoer("undoMoneyCategory", result.undo));
        },
        { once: !input.id, onFresh: () => onSaved(id ?? "") },
      );
    },
    // `moved`: how many transactions go to the other one
    removeCategory(category: Category, toId: string, onSaved: () => void, moved?: string) {
      const target = data.categories.find(({ id }) => id === toId)?.name;
      return submit(
        () => run("deleteMoneyCategory", category.id, toId),
        (result) => {
          toast(moved ? `Usunięto: ${category.name}, ${moved} w „${target}”` : `Usunięto kategorię: ${category.name}`, () => undoing(() => run("restoreMoneyCategory", category.id, result.moved ?? [], toId)));
        },
        { onFresh: onSaved },
      );
    },
    saveAccount: ({ input, difference }: ReadAccount, onSaved: () => void) =>
      submit(
        () => run("saveAccount", input),
        ({ undo }) => {
          toast(difference ? `${input.name}: korekta ${difference}` : `${input.id ? "Zapisano" : "Dodano"} konto: ${input.name}`, undoer("undoAccount", undo));
        },
        { once: !input.id, onFresh: onSaved },
      ),
    removeAccount: ({ id, name }: Account, onSaved: () => void) =>
      submit(
        () => run("removeAccount", id),
        ({ undo, archived }) => {
          toast(`${archived ? "Zarchiwizowano" : "Usunięto"} konto: ${name}`, undoer("undoAccount", undo));
        },
        { onFresh: onSaved },
      ),
    restoreAccount: ({ id, name }: Account) =>
      submit(
        () => run("unarchiveAccount", id),
        ({ undo }) => {
          toast(`Przywrócono konto: ${name}`, undoer("undoAccount", undo));
        },
      ),
    saveSub(edit: Subscription | null, input: SubInput, onSaved: () => void) {
      if (edit)
        return submit(
          () => run("updateSubscription", edit.rowId, input),
          ({ undo }) => {
            toast(`Zapisano: ${input.name}`, undo && (() => undoing(() => run("undoSubscription", undo))));
          },
          { onFresh: onSaved },
        );
      return submit(
        () => run("addSubscription", input),
        ({ id }) => {
          onSaved();
          toast(`Dodano: ${input.name}`, id ? () => undoing(() => run("undoAddSubscription", id)) : undefined);
        },
        { once: true },
      );
    },
    // Pauses it, and a paused one starts again
    pauseSub: ({ rowId, name, active }: Subscription, onSaved?: () => void) =>
      submit(
        () => run("setSubscriptionActive", rowId, !active),
        ({ undo }) => {
          toast(`${active ? "Wstrzymano" : "Wznowiono"}: ${name}`, undo && (() => undoing(() => run("undoSubscription", undo))));
        },
        { onFresh: onSaved },
      ),
    removeSub: ({ rowId, name }: Subscription, onSaved: () => void) =>
      submit(
        () => run("deleteSubscription", rowId),
        () => {
          toast(`Usunięto: ${name}`, () => undoing(() => run("restoreSubscription", rowId)));
        },
        { onFresh: onSaved },
      ),
    remindSub: ({ rowId }: Subscription, isOn: boolean) => submit(() => run("setSubscriptionRemind", rowId, isOn)),
    // `onSaved` comes with the new balances, which the second button opens
    importStatement: (accountId: string, rows: ChosenRow[], importId: string, onSaved: () => void, onFixBalance: () => void) => {
      // Not always all of them: after a lost answer the server keeps what it saved the first time
      let saved = rows.length;
      return submit(() => run("importStatement", accountId, rows, importId), ({ count }) => (saved = count ?? saved), {
        onFresh: () => {
          onSaved();
          toast(`Zaimportowano ${savedText(saved)}`, () => undoing(() => run("undoImport", importId)), "Cofnij", { label: "Popraw saldo", onPress: onFixBalance });
        },
      });
    },
    importSubs: ({ toSave, newOptions }: ReadSubs, onSaved: (rowIds: string[]) => void) => submit(() => run("importSubscriptions", data.subs.blockId, toSave, newOptions), ({ rowIds }) => onSaved(rowIds), { once: true }),
    undoSubsImport: (rowIds: string[], options: Record<string, string[]>, onSaved: () => void) =>
      submit(
        () => run("undoImportSubscriptions", rowIds, options),
        () => {
          onSaved();
          toast("Cofnięto import");
        },
      ),
    showRenewals: (isOn: boolean) => submit(() => run("showRenewals", isOn)),
    showTodayRenewals: (isOn: boolean) => submit(() => run("showTodayRenewals", isOn)),
  };
}
export type MoneyActions = ReturnType<typeof useMoneyActions>;
