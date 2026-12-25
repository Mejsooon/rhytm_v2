import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import { type MonthStats, monthStats, type Tx } from "@/features/money/model";
import type { PhoneMoney } from "@/features/phone/contract";
import { localClock } from "@/features/travel/model";

import { Place } from "~/components/place";
import { Sheet, type SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { useToast } from "~/components/toast";
import { useScreen } from "~/data/screens";
import { Failed } from "~/screens/habits/provider";
import { colors } from "~/theme";
import { useNow } from "~/utils/use-now";

import { draftOf, newDraft, type TxDraft } from "./form-model";
import { monthOf } from "./model";
import { correctionParts, txParts } from "./tx-form";
import { type MoneyActions, useMoneyActions } from "./use-money-actions";

type Value = {
  // Of the month on the screen; until it comes, of the one before it on the screen
  data: PhoneMoney;
  stats: MonthStats;
  // Another one after each change and each load, for lists that load on their own
  version: string;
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
  const [last, setLast] = useState<{ data: PhoneMoney; loadedAt: number } | null>(null);
  if (fresh && fresh !== last?.data) setLast({ data: fresh, loadedAt });
  const shown = fresh ? { data: fresh, loadedAt } : last;

  // A change can end when another month is already on the screen, and that one has to be loaded again
  const latest = useRef(refresh);
  useEffect(() => {
    latest.current = refresh;
  }, [refresh]);
  const [changes, setChanges] = useState(0);
  const refreshLatest = useCallback(() => {
    setChanges((count) => count + 1);
    return latest.current();
  }, []);

  // The saved copy can be from another day, and a new entry must not get that one
  const clock = useNow();
  const loaded = shown?.data;
  const today = loaded && localClock(loaded.timezone, clock).today;
  const data = useMemo(() => loaded && today && { ...loaded, today }, [loaded, today]);
  if (!shown || !data) return <Place title="Pieniądze">{hasFailed ? <Failed what="pieniędzy" onRetry={() => void refresh()} /> : <Txt color={colors.secondary}>Wczytuję pieniądze.</Txt>}</Place>;
  const now = monthOf(data.today);
  // The server answers with the current month when the asked one has nothing before it any more
  const viewed = month === null ? now : (fresh?.month ?? month);
  return (
    <Content data={data} version={`${shown.loadedAt} ${changes}`} month={viewed} isReady={fresh?.month === viewed} setMonth={(next) => setMonth(next >= now ? null : next)} refresh={refreshLatest} retry={hasFailed ? () => void refresh() : null}>
      {children}
    </Content>
  );
}

type NewSheet = { name: "tx"; draft: TxDraft } | { name: "correction"; tx: Tx };
type ContentProps = Pick<Value, "data" | "version" | "month" | "isReady" | "setMonth" | "retry"> & { refresh: () => Promise<void>; children: React.ReactNode };
let nextId = 1;

function Content({ data, version, month, isReady, setMonth, refresh, retry, children }: ContentProps) {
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
    version,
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
