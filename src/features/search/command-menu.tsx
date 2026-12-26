"use client";

// Empty field = today's context (loadSearchContext), a query of 2+ characters = searchAll; quick actions always show
import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { Dialog } from "radix-ui";

import { Kbd } from "@/components/controls";
import { DIALOG_ENTER } from "@/components/ui/dialog";
import { useReturnFocus } from "@/components/use-return-focus";
import { isHealthHref } from "@/features/health/consent";
import { useHealthConsent } from "@/features/health/health-gate";
import { hrefAllowed, MODULE_KEYS, type AccountModule } from "@/features/modules/model";
import { quickHref, type QuickAction } from "@/features/today/quick-request";
import { APP_NAME } from "@/lib/brand";
import { cn } from "@/lib/utils";
import { searchAll, type SearchGroup } from "./actions";
import { loadSearchContext, type ContextGroup } from "./context-actions";
import { OPEN_SEARCH_EVENT } from "./open-search";

const MIN_CHARS = 2;
const DELAY_MS = 250;
const KBD = "h-4 rounded-[4px] px-[5px] font-mono text-xs font-normal";

type Scope = "act" | ContextGroup["scope"];
type MenuItem = {
  scope: Scope;
  title: string;
  meta: string;
  href?: string;
  // A dialog on Today (quickHref) or a window event (such as rhytm:new-page)
  action?: QuickAction;
  event?: string;
};

const SCOPES: [string, string][] = [
  ["all", "Wszystko"],
  ["cal", "Kalendarz"],
  ["sport", "Sport"],
  ["hab", "Nawyki"],
  ["learn", "Nauka"],
  ["proj", "Projekty"],
  ["travel", "Podróże"],
  ["food", "Odżywianie"],
  ["mod", "Moduły"],
  ["page", "Strony"],
];
// The scope of a module that is not on the account is hidden
const SCOPE_MODULES: Record<string, AccountModule> = { learn: "nauka", proj: "projekty", travel: "podroze", food: "odzywianie" };
const GROUPS: Record<Scope, [string, string, string]> = {
  act: ["Szybkie akcje", "+", "bg-[#f6e7a6] text-[#3d3206]"],
  cal: ["Kalendarz", "▦", "bg-[#eef2fd] text-[#2643a8]"],
  sport: ["Sport", "S", "bg-[#fff1e8] text-[#9a3412]"],
  hab: ["Nawyki", "✓", "bg-[#ecf5ee] text-[#2f5239]"],
  learn: ["Nauka", "N", "bg-[#fdf6dc] text-[#7a5a06]"],
  proj: ["Projekty", "P", "bg-[#f4f4f5] text-[#3f3f46]"],
  travel: ["Podróże", "✈", "bg-[#fdf2f8] text-[#be185d]"],
  food: ["Odżywianie", "O", "bg-[#fff1e8] text-[#9a3412]"],
  mod: ["Moduły", "", "bg-[#f3effe] text-[#5b21b6]"],
  page: ["Strony", "", "bg-[#f3effe] text-[#5b21b6]"],
};
const RESULT_SCOPES: Record<SearchGroup["title"], Scope> = {
  Kalendarz: "cal",
  Sport: "sport",
  "Nawyki i sen": "hab",
  Nauka: "learn",
  Projekty: "proj",
  Podróże: "travel",
  Odżywianie: "food",
  Moduły: "mod",
  Strony: "page",
  "Wiersze stron": "page",
};

function quickActions(): MenuItem[] {
  const today = new Date();
  const yesterday = new Date(today.getTime() - 86_400_000);
  return [
    { scope: "act", title: "Dodaj blok", meta: "w kalendarzu, dziś albo na wybrany dzień", action: "blok" },
    { scope: "act", title: "Zapisz bieg", meta: "dystans, czas, tempo", href: "/sport?nowy=bieg" },
    { scope: "act", title: "Zapisz trening na siłowni", meta: "z szablonu albo od zera", action: "trening" },
    {
      scope: "act",
      title: "Zapisz sen",
      meta: `noc z ${yesterday.getDate()} na ${today.getDate()}.${String(today.getMonth() + 1).padStart(2, "0")}`,
      href: "/nawyki?nowy=sen",
    },
    { scope: "act", title: "Dodaj posiłek", meta: "przepis albo produkt na dziś", href: "/odzywianie?dodaj=1" },
    { scope: "act", title: "Nowy wyjazd", meta: "termin, budżet i lista do spakowania", href: "/podroze?nowy=1" },
    { scope: "act", title: "Szybkie dodawanie", meta: "bieg, blok, sen… jednym zdaniem", event: "rhytm:quick-add" },
    { scope: "act", title: "Nowy nawyk", meta: "harmonogram i przypomnienie", action: "nawyk" },
    { scope: "act", title: "Nowa strona", meta: "pusta kartka z tekstem, listami i bazami danych", event: "rhytm:new-page" },
  ];
}

// `modules`: modules on the account; actions of the other ones are hidden
export function CommandMenu({ modules = MODULE_KEYS }: { modules?: AccountModule[] }) {
  const [open, setOpen] = React.useState(false);
  // openSearch("cal") sets the calendar scope, Ctrl K always starts with everything
  const [initialScope, setInitialScope] = React.useState("all");
  const pathname = usePathname();

  React.useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setInitialScope("all");
        setOpen((o) => !o);
      }
    }
    const onOpenSearch = (e: Event) => {
      e.preventDefault();
      const scope: unknown = (e as CustomEvent<{ scope?: unknown } | null>).detail?.scope;
      setInitialScope(typeof scope === "string" && SCOPES.some(([k]) => k === scope) ? scope : "all");
      setOpen(true);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener(OPEN_SEARCH_EVENT, onOpenSearch);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener(OPEN_SEARCH_EVENT, onOpenSearch);
    };
  }, []);

  const returnFocus = useReturnFocus();

  // A screen change (such as "back") closes the dialog
  const [shownPathname, setShownPathname] = React.useState(pathname);
  if (shownPathname !== pathname) {
    setShownPathname(pathname);
    setOpen(false);
  }

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <Dialog.Content
          {...returnFocus}
          aria-describedby={undefined}
          className={cn(DIALOG_ENTER, "fixed top-[110px] left-1/2 z-50 flex max-h-[calc(100vh-140px)] w-[min(640px,calc(100%-32px))] -translate-x-1/2 flex-col overflow-hidden rounded-[10px] border border-black/[.07] bg-white bg-clip-padding text-sm text-foreground shadow-lg outline-none")}
        >
          <Dialog.Title className="sr-only">Szukaj</Dialog.Title>
          {/* The content mounts on opening, so every opening starts with an empty field and a fresh context */}
          <SearchPanel modules={modules} initialScope={initialScope} close={() => setOpen(false)} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function SearchPanel({ modules, initialScope, close }: { modules: AccountModule[]; initialScope: string; close: () => void }) {
  const router = useRouter();
  const listId = React.useId();
  const [query, setQuery] = React.useState("");
  // Stored with its query, so an old result cannot pass for a new one
  const [result, setResult] = React.useState<{ query: string; groups: SearchGroup[]; error?: boolean } | null>(null);
  // Stays empty on an error; the actions still work
  const [context, setContext] = React.useState<ContextGroup[]>([]);
  const [selected, setSelected] = React.useState(0);
  const [scope, setScope] = React.useState(initialScope);
  const health = useHealthConsent();
  const allowed = (item: { href?: string; action?: string }) => health || (item.action !== "trening" && !(item.href && isHealthHref(item.href)));
  const [fixedActions] = React.useState(() => quickActions().filter((a) => (!a.href || hrefAllowed(a.href, modules)) && allowed(a)));
  const latestQuery = React.useRef("");

  const trimmed = query.trim();
  const lowered = trimmed.toLowerCase();
  const current = result?.query === trimmed ? result : null;

  React.useEffect(() => {
    let mounted = true;
    loadSearchContext()
      .then((r) => mounted && r.ok && setContext(r.groups))
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  React.useEffect(() => {
    latestQuery.current = trimmed;
    if (trimmed.length < MIN_CHARS) return;
    const timer = window.setTimeout(async () => {
      const response = await searchAll(trimmed).catch(() => null);
      // Drop a response to an outdated query
      if (latestQuery.current !== trimmed) return;
      setResult({ query: trimmed, groups: response?.ok ? response.groups : [], error: !response?.ok });
    }, DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [trimmed]);

  const matches = (item: MenuItem) => `${item.title} ${item.meta}`.toLowerCase().includes(lowered);
  const data: MenuItem[] =
    trimmed.length >= MIN_CHARS
      ? (current?.groups ?? []).flatMap((g) => g.items.map((it) => ({ ...it, scope: RESULT_SCOPES[g.title] })))
      : context.flatMap((g) => g.items.map((it) => ({ ...it, scope: g.scope }))).filter(matches);
  const all: MenuItem[] = [
    ...fixedActions.filter(matches),
    ...(["cal", "sport", "hab", "learn", "proj", "travel", "food", "mod", "page"] as const).flatMap((key) => data.filter((item) => item.scope === key && allowed(item))),
  ];
  const inScope = (key: string) =>
    all.filter((item) => key === "all" || item.scope === key || item.scope === "act");
  const items = inScope(scope);
  const activeIndex = Math.min(selected, Math.max(items.length - 1, 0));
  // Enter must not open an action before the results arrive
  const waiting = trimmed.length >= MIN_CHARS && !current;
  const noResults = trimmed !== "" && !waiting && items.length === 0;

  function openItem(item: MenuItem) {
    close();
    if (item.action) router.push(quickHref(item.action));
    else if (item.event) window.dispatchEvent(new CustomEvent(item.event, { detail: {} }));
    else if (item.href) router.push(item.href);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    const n = items.length;
    if (n === 0 && e.key === "Enter" && noResults) {
      e.preventDefault();
      close();
      window.dispatchEvent(new CustomEvent("rhytm:quick-add", { detail: { text: trimmed } }));
    }
    if (n === 0) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = (activeIndex + (e.key === "ArrowDown" ? 1 : n - 1)) % n;
      setSelected(next);
      document.getElementById(`${listId}-${next}`)?.scrollIntoView?.({ block: "nearest" });
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (!waiting) openItem(items[activeIndex]);
    }
  }

  const groupCounts = new Map<Scope, number>();
  for (const item of items) groupCounts.set(item.scope, (groupCounts.get(item.scope) ?? 0) + 1);

  return (
    <>
      <div className="flex flex-none items-center gap-2.5 border-b border-black/[.07] px-4 py-3.5">
        <Search size={18} aria-hidden="true" className="flex-none text-[#52525b]" />
        <input
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={items.length > 0 ? `${listId}-${activeIndex}` : undefined}
          aria-label={`Szukaj w ${APP_NAME}`}
          value={query}
          maxLength={80}
          onChange={(e) => {
            setQuery(e.target.value);
            setSelected(0);
          }}
          onKeyDown={onKeyDown}
          placeholder="Szukaj bloków, treningów, modułów albo wpisz akcję…"
          className="min-w-0 flex-1 border-0 bg-transparent p-0 text-base leading-6 text-foreground outline-none placeholder:text-faint-foreground"
        />
        <Kbd className={KBD}>esc</Kbd>
      </div>
      <div role="group" aria-label="Zakres" className="flex flex-none flex-wrap gap-1.5 px-3 pt-2.5 pb-1">
        {SCOPES.filter(([key]) => (health || (key !== "sport" && key !== "food")) && (!SCOPE_MODULES[key] || modules.includes(SCOPE_MODULES[key]))).map(([key, name]) => {
          const count = key === "all" ? all.length : all.filter((item) => item.scope === key).length;
          const pressed = key === scope;
          return (
            <button
              key={key}
              type="button"
              aria-pressed={pressed}
              // Keeps the focus in the field, so arrows and Enter work after a scope change
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setScope(key);
                setSelected(0);
              }}
              className={cn(
                "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium",
                pressed ? "border-[#18181b] bg-[#18181b] text-white" : "border-black/10 bg-white text-[#3f3f46]",
              )}
            >
              {name}
              <span className={cn("tabular-nums", pressed ? "text-[#d4d4d8]" : "text-muted-foreground")}>{count}</span>
            </button>
          );
        })}
      </div>
      {/* Messages stay outside the list: a listbox holds only options */}
      {current?.error && <p className="m-0 px-2 py-3 text-center text-muted-foreground">Nie udało się wyszukać</p>}
      {noResults && !current?.error && (
        <div className="flex flex-col items-center gap-1 px-5 py-9 text-center">
          <b className="font-medium">Brak wyników dla „{trimmed}”</b>
          <span className="text-[13px] leading-[18px] text-[#52525b]">
            Spróbuj krótszej nazwy albo użyj{" "}
            <button
              type="button"
              onClick={() => {
                close();
                window.dispatchEvent(new CustomEvent("rhytm:quick-add", { detail: { text: trimmed } }));
              }}
              className="cursor-pointer underline decoration-[#d4d4d8] underline-offset-2"
            >
              Szybkiego dodawania
            </button>{" "}
            (Ctrl ⇧ K).
          </span>
        </div>
      )}
      <div id={listId} role="listbox" aria-label="Wyniki" aria-busy={waiting} className="max-h-[440px] min-h-0 flex-1 overflow-y-auto px-2 pt-1 pb-2">
        {items.map((item, i) => {
          const [group, symbol, color] = GROUPS[item.scope];
          return (
            <React.Fragment key={`${i}|${item.scope}|${item.title}`}>
              {items[i - 1]?.scope !== item.scope && (
                <div role="presentation" className="flex items-center gap-1.5 px-2 pt-2.5 pb-1 font-mono text-xs tracking-[.07em] text-muted-foreground uppercase">
                  {group}
                  <span className="text-muted-foreground tabular-nums">{groupCounts.get(item.scope)}</span>
                </div>
              )}
              <div
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === activeIndex}
                onMouseMove={() => setSelected(i)}
                onClick={() => openItem(item)}
                className={cn("flex cursor-pointer items-center gap-3 rounded-md p-2 hover:bg-black/[.04]", i === activeIndex && "bg-black/[.04]")}
              >
                <span aria-hidden="true" className={cn("grid size-[30px] flex-none place-items-center rounded-md text-[13px] font-bold", color)}>
                  {symbol || Array.from(item.title)[0]?.toLocaleUpperCase("pl")}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{item.title}</span>
                  {item.meta && <span className="block truncate text-xs text-muted-foreground tabular-nums">{item.meta}</span>}
                </span>
                {i === activeIndex && <Kbd className={KBD}>↵</Kbd>}
              </div>
            </React.Fragment>
          );
        })}
      </div>
      <div className="flex flex-none items-center gap-3.5 border-t border-black/[.07] bg-black/[.02] px-3.5 py-2.5 font-mono text-xs text-muted-foreground">
        <span>
          <Kbd className={cn(KBD, "mr-[3px]")}>↑</Kbd>
          <Kbd className={cn(KBD, "mr-[3px]")}>↓</Kbd> wybierz
        </span>
        <span>
          <Kbd className={cn(KBD, "mr-[3px]")}>↵</Kbd> otwórz
        </span>
        <span className="ml-auto">hasła nie są przeszukiwane</span>
      </div>
    </>
  );
}
