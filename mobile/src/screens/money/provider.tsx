import { createContext, useContext, useMemo, useState } from "react";

import { type MoneyData, type MonthStats, monthStats, type Tx } from "@/features/money/model";

import { Place } from "~/components/place";
import { Sheet, type SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { useToast } from "~/components/toast";
import { useScreen } from "~/data/screens";
import { Failed } from "~/screens/habits/provider";
import { colors } from "~/theme";

import { draftOf, newDraft, type TxDraft } from "./form-model";
import { monthOf } from "./model";
import { correctionParts, txParts } from "./tx-form";
import { type MoneyActions, useMoneyActions } from "./use-money-actions";

type Value = {
  // Of the month on the screen; until it comes, of the one before it on the screen
  data: MoneyData;
  stats: MonthStats;
  loadedAt: number;
  month: string;
  // False until the data of `month` is here
  isReady: boolean;
  setMonth: (month: string) => void;
  actions: MoneyActions;
  openAdd: (categoryId?: string) => void;
  openTx: (tx: Tx) => void;
  notYet: (what: string) => void;
  retry: (() => void) | null;
};
const MoneyContext = createContext<Value | null>(null);
export function useMoney(): Value {
  const value = useContext(MoneyContext);
  if (!value) throw new Error("Outside of MoneyProvider");
  return value;
}

// One copy of the month for the main screen, the transactions and a category
export function MoneyProvider({ children }: { children: React.ReactNode }) {
  // null: the current one
  const [month, setMonth] = useState<string | null>(null);
  const { data: fresh, loadedAt, hasFailed, refresh } = useScreen("money", month);
  const [last, setLast] = useState<{ data: MoneyData; loadedAt: number } | null>(null);
  if (fresh && fresh !== last?.data) setLast({ data: fresh, loadedAt });
  const shown = fresh ? { data: fresh, loadedAt } : last;
  if (!shown) return <Place title="Pieniądze">{hasFailed ? <Failed what="pieniędzy" onRetry={() => void refresh()} /> : <Txt color={colors.secondary}>Wczytuję pieniądze.</Txt>}</Place>;
  const now = monthOf(shown.data.today);
  // The server answers with the current month when the asked one has nothing before it any more
  return (
    <Content {...shown} month={fresh?.month ?? month ?? now} isReady={fresh !== null} setMonth={(next) => setMonth(next >= now ? null : next)} refresh={refresh} retry={hasFailed ? () => void refresh() : null}>
      {children}
    </Content>
  );
}

type NewSheet = { name: "tx"; draft: TxDraft } | { name: "correction"; tx: Tx };
type ContentProps = Pick<Value, "data" | "loadedAt" | "month" | "isReady" | "setMonth" | "retry"> & { refresh: () => Promise<void>; children: React.ReactNode };
let nextId = 1;

function Content({ data, loadedAt, month, isReady, setMonth, refresh, retry, children }: ContentProps) {
  const toast = useToast();
  const stats = useMemo(() => monthStats(data), [data]);
  const actions = useMoneyActions(data, month, refresh);
  const [sheet, setSheet] = useState<(NewSheet & { id: number }) | null>(null);
  const [openId, setOpenId] = useState(0);
  const show = (next: NewSheet) => {
    const id = nextId++;
    setSheet({ ...next, id });
    setOpenId(id);
  };
  // The one that was open when this was made: a late answer must not close a form opened since
  const close = () => setOpenId((id) => (id === sheet?.id ? 0 : id));
  const value: Value = {
    data,
    stats,
    loadedAt,
    month,
    isReady,
    setMonth,
    actions,
    openAdd: (categoryId) => show({ name: "tx", draft: newDraft(data, month, categoryId) }),
    openTx: (tx) => show(tx.kind === "correction" ? { name: "correction", tx } : { name: "tx", draft: draftOf(tx, data) }),
    notYet: (what) => toast(`${what}: jeszcze nie działa w tej wersji aplikacji.`),
    retry,
  };
  const partsOf = (current: NewSheet & { id: number }): SheetParts => {
    if (current.name === "correction") return correctionParts(current.tx, data, () => void actions.remove(current.tx, close));
    const { id, draft } = current;
    const change = (next: Partial<TxDraft>) => setSheet((now) => (now?.id === id && now.name === "tx" ? { ...now, draft: { ...now.draft, ...next } } : now));
    return txParts(id, { draft, change, close });
  };
  const parts = sheet && partsOf(sheet);
  return (
    <MoneyContext value={value}>
      {children}
      {parts && (
        <Sheet open={openId === sheet?.id} onClose={close} title={parts.title} subtitle={parts.subtitle} isTall={parts.isTall}>
          {parts.body}
        </Sheet>
      )}
    </MoneyContext>
  );
}
