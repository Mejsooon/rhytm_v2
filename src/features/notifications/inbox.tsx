"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Activity, Bell, CalendarDays, CreditCard, Folder, ListChecks, Moon, Plane, Sun, Trophy, Utensils, Wallet } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/controls";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { todayIso } from "@/components/controls/calendar-math";
import { useInShell } from "@/components/shell/sidebar-state";
import { cn } from "@/lib/utils";
import { markRead } from "./inbox-actions";

export type InboxItem = {
  id: string;
  kind: keyof typeof ICONS;
  title: string;
  body: string;
  url: string;
  createdAt: string;
  read: boolean;
};

export type Inbox = { items: InboxItem[]; timeZone: string };

// null = failed to load, including a redirect to the login page instead of JSON
const loadInbox = (): Promise<Inbox | null> =>
  fetch("/api/powiadomienia")
    .then((r) => (r.ok ? (r.json() as Promise<Inbox>) : null))
    .catch(() => null);

const BLUE = "bg-[#eef2fd] text-[#2643a8]";
const PURPLE = "bg-[#f3effe] text-[#5b21b6]";
const ORANGE = "bg-[#fff1e8] text-[#9a3412]";
const GREEN = "bg-[#ecf5ee] text-[#2f5239]";
const YELLOW = "bg-[#fdf4d7] text-[#7a5a06]";
export const ICONS = {
  block: { Icon: CalendarDays, className: BLUE },
  habit: { Icon: ListChecks, className: GREEN },
  renewal: { Icon: CreditCard, className: PURPLE },
  sport: { Icon: Activity, className: ORANGE },
  renewed: { Icon: CreditCard, className: PURPLE },
  record: { Icon: Trophy, className: YELLOW },
  streak: { Icon: ListChecks, className: GREEN },
  today: { Icon: Sun, className: YELLOW },
  summary: { Icon: Moon, className: BLUE },
  ask: { Icon: CalendarDays, className: BLUE },
  week: { Icon: Activity, className: ORANGE },
  limit: { Icon: Wallet, className: YELLOW },
  risk: { Icon: Folder, className: ORANGE },
  meal: { Icon: Utensils, className: ORANGE },
  flight: { Icon: Plane, className: PURPLE },
  checkin: { Icon: Plane, className: PURPLE },
  payment: { Icon: CreditCard, className: PURPLE },
  bedtime: { Icon: Moon, className: GREEN },
};
// A kind added later in the database gets the bell instead of crashing the list
const iconOfKind = (kind: string) =>
  Object.hasOwn(ICONS, kind) ? ICONS[kind as InboxItem["kind"]] : { Icon: Bell, className: "bg-black/[.04] text-foreground" };

function useInbox() {
  const router = useRouter();
  const [inbox, setInbox] = React.useState<Inbox | null>(null);
  const [loadFailed, setLoadFailed] = React.useState(false);
  const load = React.useCallback(async () => {
    const result = await loadInbox();
    setLoadFailed(!result);
    if (result) setInbox(result);
  }, []);

  React.useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") void load();
    };
    refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, [load]);

  const items = inbox?.items ?? [];
  const unread = items.filter((item) => !item.read);
  const timeZone = inbox?.timeZone ?? "Europe/Warsaw";

  const dayOf = (iso: string) =>
    new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(
      new Date(iso),
    );
  const today = todayIso(timeZone);
  const formatWhen = (iso: string) => {
    const daysAgo = Math.round((Date.parse(today) - Date.parse(dayOf(iso))) / 86_400_000);
    const format: Intl.DateTimeFormatOptions =
      daysAgo === 0 ? { hour: "2-digit", minute: "2-digit" } : daysAgo < 7 ? { weekday: "short" } : { day: "2-digit", month: "2-digit" };
    return new Intl.DateTimeFormat("pl-PL", { timeZone, ...format }).format(new Date(iso));
  };
  const groups = (unreadOnly: boolean) => {
    const visible = unreadOnly ? unread : items;
    return [
      ["Dziś", visible.filter((item) => dayOf(item.createdAt) === today)] as const,
      ["Wcześniej", visible.filter((item) => dayOf(item.createdAt) !== today)] as const,
    ].filter(([, list]) => list.length > 0);
  };

  async function markAsRead(ids: string[]) {
    if (ids.length === 0) return;
    setInbox((d) => d && { ...d, items: d.items.map((item) => (ids.includes(item.id) ? { ...item, read: true } : item)) });
    const result = await markRead(ids).catch(() => null);
    if (result?.ok) return;
    toast.error("Nie udało się zapisać. Spróbuj ponownie.");
    await load();
  }

  function openItem(item: InboxItem) {
    if (!item.read) void markAsRead([item.id]);
    // In-app addresses only
    if (item.url.startsWith("/") && !item.url.startsWith("//")) router.push(item.url);
  }

  return { inbox, loadFailed, load, items, unread, groups, formatWhen, markAsRead, openItem };
}

// A guest on the 404 page has no session, so the bell neither shows nor calls the server
export function NotificationBell() {
  return useInShell() ? <ShellBell /> : null;
}

function ShellBell() {
  const { inbox, loadFailed, load, items, unread, groups: groupItems, formatWhen, markAsRead, openItem: follow } = useInbox();
  const [open, setOpen] = React.useState(false);
  const [leaving, setLeaving] = React.useState(false);
  const [unreadOnly, setUnreadOnly] = React.useState(false);
  const groups = groupItems(unreadOnly);

  // A kept page (<Activity>) would replay the exit on return, so following a link closes at once
  function leave() {
    setLeaving(true);
    setOpen(false);
  }
  function openItem(item: InboxItem) {
    leave();
    follow(item);
  }

  const unreadCount = unread.length;
  const name = unreadCount > 0 ? `Powiadomienia, ${unreadCount} nieprzeczytane` : "Powiadomienia";

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) return;
        setLeaving(false);
        void load();
      }}
    >
      <DialogTrigger asChild>
        <button
          type="button"
          aria-label={name}
          title="Powiadomienia"
          className={cn(
            "relative grid size-[34px] flex-none cursor-pointer place-items-center rounded-[8px] border-0 p-0 outline-none focus-visible:shadow-focus",
            open
              ? "bg-black/[.06] text-foreground"
              : "bg-transparent text-muted-foreground hover:bg-black/[.04] hover:text-foreground",
          )}
        >
          <Bell size={16} aria-hidden="true" />
          {unreadCount > 0 && (
            <span
              aria-hidden="true"
              className="absolute top-[7px] right-[8px] size-[7px] rounded-full bg-[#c2410c] shadow-[0_0_0_2px_#fff]"
            />
          )}
        </button>
      </DialogTrigger>
      {/* A fixed height: a centred window would jump with every change of the filter */}
      <DialogContent
        animateExit={!leaving}
        aria-describedby={undefined}
        className="flex h-[min(560px,80vh)] flex-col gap-0 overflow-hidden p-0 text-sm sm:max-w-[520px]"
      >
        <header className="flex min-h-14 flex-none items-center justify-between gap-2 pt-1 pr-14 pl-5">
          <DialogTitle className="m-0 font-medium tracking-[-0.01em]">Powiadomienia</DialogTitle>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => void markAsRead(unread.map((item) => item.id))}
              className="cursor-pointer border-0 bg-transparent p-0 text-[12.5px] font-medium text-muted-foreground underline decoration-[#d4d4d8] underline-offset-[3px] outline-none hover:text-foreground focus-visible:shadow-focus"
            >
              Oznacz wszystkie jako przeczytane
            </button>
          )}
        </header>
        <Tabs value={unreadOnly ? "unread" : "all"} onValueChange={(v) => setUnreadOnly(v === "unread")} className="flex-none gap-0">
          <TabsList aria-label="Filtr powiadomień" className="mx-5 h-8 w-auto gap-0 overflow-hidden rounded-[6px] border border-input bg-white p-0 shadow-xs group-data-[orientation=horizontal]/tabs:h-8">
            {[
              ["all", "Wszystkie"],
              ["unread", "Nieprzeczytane"],
            ].map(([value, label]) => (
              <TabsTrigger
                key={value}
                value={value}
                className="h-8 rounded-none border-0 border-l border-input px-3 text-sm text-muted-foreground first:border-l-0 data-[state=active]:bg-black/[.06] data-[state=active]:text-foreground data-[state=active]:shadow-none dark:data-[state=active]:bg-black/[.06]"
              >
                {label}
                {value === "unread" && unreadCount > 0 && (
                  <span className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-[4px] bg-foreground px-1.5 font-mono text-xs font-medium text-white tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <div className="min-h-0 flex-1 overflow-y-auto px-3 pt-1.5 pb-2">
          {groups.map(([group, list]) => (
            <React.Fragment key={group}>
              <div className="px-2 pt-2.5 pb-1 font-mono text-xs tracking-[.07em] text-muted-foreground uppercase">{group}</div>
              {list.map((item) => {
                const { Icon, className } = iconOfKind(item.kind);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => openItem(item)}
                    className={cn(
                      "flex w-full cursor-pointer items-center gap-3 rounded-[6px] border-0 py-2.5 pr-2.5 pl-2 text-left text-sm text-foreground outline-none hover:bg-black/[.04] focus-visible:bg-black/[.04]",
                      item.read ? "bg-transparent" : "bg-[rgba(208,104,42,.04)]",
                    )}
                  >
                    <span aria-hidden="true" className={cn("grid size-8 flex-none place-items-center rounded-[6px]", className)}>
                      <Icon size={16} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={cn("block", item.read ? "font-medium text-[#3f3f46]" : "font-semibold")}>{item.title}</span>
                      <span className="mt-px block text-xs leading-4 text-muted-foreground">{item.body}</span>
                    </span>
                    <span className="flex flex-none items-center gap-2">
                      <span className="font-mono text-xs text-muted-foreground tabular-nums">{formatWhen(item.createdAt)}</span>
                      {/* The dot keeps its space after reading, so the times stay aligned */}
                      {item.read ? (
                        <span aria-hidden="true" className="size-2" />
                      ) : (
                        <span role="img" aria-label="nieprzeczytane" className="size-2 rounded-[2px] bg-[#d0682a]" />
                      )}
                    </span>
                  </button>
                );
              })}
            </React.Fragment>
          ))}
          {groups.length === 0 &&
            (inbox ? (
              <div className="flex h-full flex-col items-center justify-center gap-1 px-7 text-center">
                <span aria-hidden="true" className="grid size-11 place-items-center rounded-[8px] bg-black/[.04] text-muted-foreground">
                  <Bell size={20} />
                </span>
                <b className="mt-2 text-[15px] font-semibold">
                  {items.length > 0 ? "Wszystko przeczytane" : "Nie masz jeszcze powiadomień"}
                </b>
                <span className="text-[13px] leading-[18px] text-muted-foreground">
                  {items.length > 0
                    ? "Nowe przypomnienia o blokach, nawykach i odnowieniach pojawią się tutaj."
                    : "Tu zobaczysz przypomnienia o blokach, nawykach, odnowieniach subskrypcji i nowe rekordy."}
                </span>
              </div>
            ) : (
              <p className="m-0 px-4 py-6 text-center text-muted-foreground">
                {loadFailed ? "Nie udało się wczytać powiadomień." : "Wczytywanie…"}
              </p>
            ))}
        </div>
        <footer className="flex flex-none items-center justify-between gap-2 border-t border-border bg-black/[.02] py-2 pr-3 pl-5">
          <span className="text-xs text-muted-foreground">Starsze niż 30 dni znikają same.</span>
          <Button asChild variant="ghost" size="xs">
            <Link href="/ustawienia/powiadomienia" onClick={leave}>
              Ustawienia powiadomień
            </Link>
          </Button>
        </footer>
      </DialogContent>
    </Dialog>
  );
}
