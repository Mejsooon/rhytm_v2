import { useRouter } from "expo-router";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import { type Account, type Category, type MonthStats, monthStats, type Tx } from "@/features/money/model";
import type { Subscription } from "@/features/money/subscriptions";
import type { PhoneMoney } from "@/features/phone/contract";
import { LIMIT_INFO, limitTitle } from "@/features/plan/limits";
import { plPlural } from "@/features/sport/model";
import { localClock } from "@/features/travel/model";

import { limitParts } from "~/components/limit-sheet";
import { Place } from "~/components/place";
import { Sheet, type SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { useToast } from "~/components/toast";
import { useScreen } from "~/data/screens";
import { Failed } from "~/screens/habits/provider";
import { colors } from "~/theme";
import { useNow } from "~/utils/use-now";

import { draftOf, newDraft, type TxDraft } from "./form-model";
import { type StatementDraft, statementDraft, SUBS_DRAFT, type SubsDraft } from "./import-model";
import { statementParts, subsImportParts } from "./import-sheets";
import { monthOf } from "./model";
import { type AccountDraft, accountDraft, type CategoryDraft, categoryDraft, readCategory } from "./setup-model";
import { accountParts, categoryParts } from "./setup-sheets";
import { subParts } from "./sub-form";
import { dueFrom, newSub, subDraftOf } from "./subs-model";
import { correctionParts, type Entry, entryParts } from "./tx-form";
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
  openFixed: () => void;
  openSub: (sub: Subscription) => void;
  editSub: (sub: Subscription) => void;
  // null: a new one. `entry`: the one being typed, which comes back with the new category.
  openCategory: (category: Category | null, entry?: TxDraft) => void;
  openAccount: (account: Account | null) => void;
  openStatement: () => void;
  openSubsImport: () => void;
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
  // Balances are the same in every month, and the copy of another month can be older than the last change
  const [newest, setNewest] = useState(last);
  if (fresh && fresh !== newest?.data && loadedAt >= (newest?.loadedAt ?? 0)) setNewest({ data: fresh, loadedAt });
  const accounts = newest?.data.accounts;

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
  const data = useMemo(() => loaded && today && { ...loaded, today, accounts: accounts ?? loaded.accounts, subs: { ...loaded.subs, subs: loaded.subs.subs.map((sub) => dueFrom(sub, today)) } }, [loaded, today, accounts]);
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

// For what happens after a wait: a late answer, or a button of a message
function useLatest<Value>(value: Value) {
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  }, [value]);
  return useCallback(() => latest.current, []);
}

type NewSheet = { name: "tx"; entry: Entry } | { name: "correction"; tx: Tx } | { name: "sub"; sub: Subscription } | { name: "category"; draft: CategoryDraft; entry?: TxDraft } | { name: "account"; draft: AccountDraft } | { name: "statement"; draft: StatementDraft } | { name: "subs"; draft: SubsDraft } | { name: "limit"; entry?: Entry };
type ContentProps = Pick<Value, "data" | "version" | "month" | "isReady" | "setMonth" | "retry"> & { refresh: () => Promise<void>; children: React.ReactNode };
let nextId = 1;

function Content({ data, version, month, isReady, setMonth, refresh, retry, children }: ContentProps) {
  const toast = useToast();
  const stats = useMemo(() => monthStats(data), [data]);
  const router = useRouter();
  const [sheet, setSheet] = useState<(NewSheet & { id: number }) | null>(null);
  const [openId, setOpenId] = useState(0);
  const show = (next: NewSheet) => {
    const id = nextId++;
    setSheet({ ...next, id });
    setOpenId(id);
  };
  // The one that was open when this was made: a late answer must not close a form opened since
  const close = () => setOpenId((id) => (id === sheet?.id ? 0 : id));
  // In place of the open one, unless it was closed in the meantime
  const swap = (from: number, next: NewSheet) => {
    const id = nextId++;
    setSheet((now) => (now?.id === from ? { ...next, id } : now));
    setOpenId((now) => (now === from ? id : now));
  };
  const latestId = useLatest(openId);
  const latestData = useLatest(data);
  // Changed one render later: together with the new copy of this month, that copy would never be shown nor remembered
  const [nextMonth, setNextMonth] = useState<{ month: string } | null>(null);
  const latestSetMonth = useLatest(setMonth);
  useEffect(() => {
    if (nextMonth) latestSetMonth()(nextMonth.month);
  }, [nextMonth, latestSetMonth]);
  const actions = useMoneyActions(data, month, refresh, () => {
    if (latestId() !== openId) return false;
    show({ name: "limit", entry: openId !== 0 && sheet?.name === "tx" ? sheet.entry : undefined });
    return true;
  });
  const value: Value = {
    data,
    stats,
    version,
    month,
    isReady,
    setMonth,
    actions,
    openAdd: (categoryId) => show({ name: "tx", entry: { draft: newDraft(data, month, categoryId), sub: null } }),
    openTx: (tx) => show(tx.kind === "correction" ? { name: "correction", tx } : { name: "tx", entry: { draft: draftOf(tx, data), sub: null } }),
    openFixed: () => show({ name: "tx", entry: { draft: newDraft(data, month), sub: newSub(data) } }),
    openSub: (sub) => show({ name: "sub", sub }),
    editSub: (sub) => show({ name: "tx", entry: { draft: newDraft(data, month), sub: subDraftOf(sub, data) } }),
    openCategory: (category, entry) => show({ name: "category", draft: categoryDraft(category, data), entry }),
    openAccount: (account) => show({ name: "account", draft: accountDraft(account, data) }),
    openStatement: () => show({ name: "statement", draft: statementDraft(data) }),
    openSubsImport: () => show({ name: "subs", draft: SUBS_DRAFT }),
    retry,
  };
  const partsOf = (current: NewSheet & { id: number }): SheetParts => {
    const { id } = current;
    const patch = <Name extends NewSheet["name"]>(name: Name, change: (one: Extract<NewSheet, { name: Name }>) => NewSheet) =>
      setSheet((now) => (now?.id === id && now.name === name ? { ...change(now as unknown as Extract<NewSheet, { name: Name }>), id } : now));
    switch (current.name) {
      case "correction":
        return correctionParts(current.tx, data, () => void actions.remove(current.tx, close));
      case "tx":
        return entryParts(id, { entry: current.entry, update: (change) => patch("tx", (one) => ({ ...one, entry: change(one.entry) })), close });
      case "sub":
        return subParts(data.subs.subs.find(({ rowId }) => rowId === current.sub.rowId) ?? current.sub, close);
      case "category": {
        const { draft, entry } = current;
        return categoryParts({
          draft,
          count: readCategory(draft, data, month).count,
          change: (next) => patch("category", (one) => ({ ...one, draft: { ...one.draft, ...next } })),
          close,
          onSaved: entry && ((categoryId) => swap(id, { name: "tx", entry: { draft: { ...entry, categoryId }, sub: null } })),
          onRemoved: () => {
            if (latestId() !== id) return;
            close();
            router.dismissTo("/moduly/pieniadze");
          },
        });
      }
      case "account":
        return accountParts({ draft: current.draft, change: (next) => patch("account", (one) => ({ ...one, draft: { ...one.draft, ...next } })), close });
      case "statement":
        return statementParts({
          draft: current.draft,
          data,
          change: (next) => patch("statement", (one) => ({ ...one, draft: { ...one.draft, ...next } })),
          onSaved: (day) => {
            close();
            setNextMonth({ month: monthOf(day) });
          },
          onFixBalance: () => {
            const now = latestData();
            const account = now.accounts.find(({ id: accountId }) => accountId === current.draft.accountId);
            if (account) show({ name: "account", draft: accountDraft(account, now) });
          },
        });
      case "subs":
        return subsImportParts({ draft: current.draft, change: (next) => patch("subs", (one) => ({ ...one, draft: { ...one.draft, ...next } })), close });
      case "limit":
        return limitParts({
          title: limitTitle("subscriptions"),
          amount: plPlural(LIMIT_INFO.subscriptions.limit, "subskrypcja", "subskrypcje", "subskrypcji"),
          advice: "Możesz też zwolnić miejsce: usuń subskrypcję, której już nie masz. Zapisane płatności zostaną.",
          onPlans: () => {
            close();
            toast("Porównanie planów: jeszcze nie działa w tej wersji aplikacji.");
          },
          onClose: () => (current.entry ? swap(id, { name: "tx", entry: current.entry }) : close()),
        });
    }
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
