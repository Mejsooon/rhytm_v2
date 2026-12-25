import { formatMoney, type MoneyData, type Tx } from "@/features/money/model";

import { run } from "~/auth/session";
import { useToast } from "~/components/toast";
import { useSend } from "~/data/use-send";

import type { ReadTx, TxDraft } from "./form-model";
import { monthOf, monthWord, txRow } from "./model";

const KINDS = { expense: "Wydatek", income: "Przychód", transfer: "Przelew" } as const;

// `month`: the one on the screen
export function useMoneyActions(data: MoneyData, month: string, refresh: () => Promise<void>) {
  const toast = useToast();
  const { submit, undoing } = useSend(refresh, "Nie wiadomo, czy to się zapisało. Sprawdź w transakcjach.");
  const discard = (id?: string) => (id ? () => undoing(() => run("discardTransaction", id)) : undefined);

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
          toast(tx.kind === "correction" ? "Usunięto korektę" : `Usunięto: ${txRow(tx, data).title}`, () => undoing(() => run("restoreTransactions", [tx.id])));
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
  };
}
export type MoneyActions = ReturnType<typeof useMoneyActions>;
