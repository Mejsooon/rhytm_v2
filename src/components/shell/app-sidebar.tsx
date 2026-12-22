"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Check, Flame, Plus, Search, Settings, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { RhytmLogo } from "@/components/brand/rhytm-logo";
import type { IsoDate } from "@/components/controls/calendar-math";
import { Button, FIELD, Kbd } from "@/components/controls";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { setHabitCheck, setHabitPinned, setHabitProgress } from "@/features/habits/actions";
import type { PageSummary } from "@/features/pages/load-pages";
import { PageIcon } from "@/features/pages/page-icon";
import { PageMenu } from "@/features/pages/page-menu";
import { HelpMenu } from "@/features/help/help-menu";
import { AddModuleMenu, ModuleMenu } from "@/features/modules/module-menu";
import { MODULE_KEYS, type AccountModule } from "@/features/modules/model";
import type { Plan } from "@/features/plan/limits";
import { openSearch } from "@/features/search/open-search";
import { usePagesStore } from "@/features/pages/use-pages-store";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarSeparator,
  useSidebar,
} from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";
import { AccountPopover, type SidebarUser } from "./account-popover";
import type { SidebarData } from "./load-sidebar";
import { CHAT_ITEM, NAV_MODULES } from "./nav-items";
import { SECTIONS_COOKIE, SectionList, SectionToggle } from "./sidebar-section";

const ITEM =
  "relative flex h-8 items-center gap-2.5 rounded-[6px] px-2 text-sm font-medium no-underline transition-colors outline-none focus-visible:shadow-focus focus-visible:ring-0";
// overflow-visible: SidebarMenuButton has overflow-hidden, which clipped the line that sticks out of the item
const ACTIVE_BACKGROUND =
  "overflow-visible bg-black/5 hover:bg-black/5 active:bg-black/5 before:absolute before:top-[7px] before:bottom-[7px] before:-left-2 before:w-[3px] before:rounded-r-[2px] before:bg-[#3f7350] before:content-['']";
const ACTIVE_ITEM = `${ACTIVE_BACKGROUND} text-foreground [&>svg]:text-[#2f5239]`;
const PLAIN_ITEM = "text-[#3f3f46] hover:bg-black/[.04] hover:text-foreground [&>svg]:text-muted-foreground";
const GROUP_LABEL = "text-xs font-medium text-muted-foreground";
const GROUP_RESET = "h-auto rounded-none";
const COUNT = "ml-auto text-xs text-muted-foreground tabular-nums";

// The shadcn icon mode forces 32 px with !, so override it with the same variant
const RAIL_ITEM =
  "grid size-9 flex-none place-items-center rounded-[8px] no-underline outline-none transition-colors focus-visible:shadow-focus focus-visible:ring-0 group-data-[collapsible=icon]:size-9! group-data-[collapsible=icon]:p-0!";
// Separator has data-[orientation=horizontal]:w-full, so override the width with the same variant
const RAIL_SEPARATOR = "mx-0 my-1.5 h-px w-6 flex-none bg-black/[.08] data-[orientation=horizontal]:w-6";

// Constant: a new [] on every render would reset the pages store in a loop
const NO_PAGES: PageSummary[] = [];
const NO_PINNED: SidebarData["pinned"] = [];
const NO_HABITS: NonNullable<SidebarData["habits"]> = [];
const NO_CLOSED: string[] = [];

// Order comes from `position`, and favorites show only in their own section. Dragging within a section reorders,
// dropping in the other section toggles the favorite. Subpages are not listed: on a subpage its main page is
// highlighted. Needs SidebarStateProvider.
export function AppSidebar({
  user,
  pages = NO_PAGES,
  plan,
  counts = {},
  pinned = NO_PINNED,
  habits = NO_HABITS,
  today = new Date().toISOString().slice(0, 10) as IsoDate,
  closedSections = NO_CLOSED,
  modules = MODULE_KEYS,
  assistant = false,
}: {
  user: SidebarUser;
  pages?: PageSummary[];
  plan?: Plan;
  counts?: SidebarData["counts"];
  pinned?: SidebarData["pinned"];
  // null = habits failed to load (the group disappears); [] = there are none
  habits?: SidebarData["habits"];
  today?: IsoDate;
  // Closed sections from the cookie: "moduly", "strony"
  closedSections?: string[];
  modules?: AccountModule[];
  // The account may use the assistant
  assistant?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [closed, setClosed] = React.useState(closedSections);
  function toggleSection(section: "moduly" | "strony") {
    const next = closed.includes(section) ? closed.filter((k) => k !== section) : [...closed, section];
    document.cookie = `${SECTIONS_COOKIE}=${next.join(".")}; path=/; max-age=31536000; samesite=lax`;
    setClosed(next);
  }
  // Checks show right away; fresh server data (a new `pinned`) clears the overrides
  const [overrides, setOverrides] = React.useState<Record<string, boolean>>({});
  const [previousPinned, setPreviousPinned] = React.useState(pinned);
  if (previousPinned !== pinned) {
    setPreviousPinned(pinned);
    setOverrides({});
  }
  const isDone = (h: { id: string; doneToday: boolean }) => overrides[h.id] ?? h.doneToday;
  // `undo`: called from "Cofnij" in the toast, so no second toast; `qty` and `minutes`: the partial amount or the
  // minutes of the day that it restores
  async function check(h: { id: string; name: string }, done: boolean, undo = false, qty?: number, minutes?: number) {
    setOverrides((n) => ({ ...n, [h.id]: done }));
    const request: ReturnType<typeof setHabitCheck> =
      qty !== undefined
        ? setHabitProgress(h.id, today, qty)
        : minutes === undefined
          ? setHabitCheck(h.id, today, done)
          : setHabitCheck(h.id, today, done, minutes);
    const result = await request.catch(() => null);
    if (!result?.ok) {
      setOverrides((n) => ({ ...n, [h.id]: !done }));
      toast.error("Nie udało się zapisać. Spróbuj ponownie.", {
        action: { label: "Ponów", onClick: () => void check(h, done, undo, qty, minutes) },
      });
      return;
    }
    if (!undo) {
      toast(`„${h.name}” ${done ? "odhaczone" : "odznaczone"}`, {
        duration: 6000,
        action: { label: "Cofnij", onClick: () => void check(h, !done, true, done ? result.removedQty : undefined, result.removedMinutes) },
      });
    }
    router.refresh();
  }
  // Pins show right away. An override lives as long as saves of that habit run (pending). Saves of one habit run in
  // order, so the last click wins. An error restores the last confirmed value.
  const habitList = habits ?? NO_HABITS;
  type Habit = NonNullable<SidebarData["habits"]>[number];
  const [pins, setPins] = React.useState<Record<string, { value: boolean; pending: number }>>({});
  const [previousHabits, setPreviousHabits] = React.useState(habits);
  if (previousHabits !== habits) {
    setPreviousHabits(habits);
    // The first fresh data after a finished save wins, whether it agrees or not; during a save the override stays
    setPins((n) => Object.fromEntries(Object.entries(n).filter(([, e]) => e.pending > 0)));
  }
  const saves = React.useRef<Record<string, { queue: Promise<void>; confirmed: boolean }>>({});
  const isPinned = (h: Habit) => pins[h.id]?.value ?? h.pinned;
  function pin(h: Habit, value: boolean) {
    const save = (saves.current[h.id] ??= { queue: Promise.resolve(), confirmed: h.pinned });
    // With no save running, what is visible now is the starting point
    if ((pins[h.id]?.pending ?? 0) === 0) save.confirmed = isPinned(h);
    setPins((n) => ({ ...n, [h.id]: { value, pending: (n[h.id]?.pending ?? 0) + 1 } }));
    save.queue = save.queue.then(async () => {
      const result = await setHabitPinned(h.id, value).catch(() => null);
      if (result?.ok) save.confirmed = value;
      else toast.error(result?.message ?? "Nie udało się zapisać. Spróbuj ponownie.");
      setPins((n) => {
        const left = (n[h.id]?.pending ?? 1) - 1;
        return { ...n, [h.id]: { value: left > 0 ? n[h.id].value : save.confirmed, pending: left } };
      });
    });
  }
  // A newly pinned habit takes today from the list and has no streak until fresh server data arrives
  const habitRows = habitList
    .filter(isPinned)
    .map(
      (h): SidebarData["pinned"][number] | (Omit<SidebarData["pinned"][number], "streak"> & { streak: null }) =>
        pinned.find((p) => p.id === h.id) ?? { id: h.id, name: h.name, streak: null, doneToday: h.doneToday, scheduledToday: h.scheduledToday },
    );
  const scheduled = habitRows.filter((h) => h.scheduledToday);
  const doneCount = scheduled.filter(isDone).length;
  const collapsed = useSidebar().state === "collapsed";
  const store = usePagesStore(pages);
  const pageList = store.pages;
  // Ctrl on the server so that the HTML matches; ⌘ on a Mac after hydration
  const mac = React.useSyncExternalStore(
    () => () => {},
    () => /Mac|iPhone|iPad/.test(navigator.platform),
    () => false,
  );

  const [editedId, setEditedId] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState("");
  // Esc and Enter end the edit themselves; the flag blocks a second save from onBlur when the field unmounts
  const finished = React.useRef(false);
  const [draggedId, setDraggedId] = React.useState<string | null>(null);
  // Drop target under the pointer: a row (before it, or after it with `after`), or the end of a section (its header and
  // the strip below the last row)
  const [dropTarget, setDropTarget] = React.useState<
    { kind: "row"; id: string; after: boolean } | { kind: "end"; favorites: boolean } | null
  >(null);

  const activePage = pageList.find((p) => pathname === `/strony/${p.id}`);
  const activePageId = activePage?.id;
  const activePageTitle = activePage?.title;

  React.useEffect(() => {
    if (activePageId === undefined) return;
    function onKey(e: KeyboardEvent) {
      if (e.key !== "F2") return;
      const target = e.target as HTMLElement | null;
      if (target && (target.closest("input, textarea, select, [contenteditable='true']") !== null)) return;
      e.preventDefault();
      finished.current = false;
      setDraft(activePageTitle ?? "");
      setEditedId(activePageId ?? null);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activePageId, activePageTitle]);

  function saveName(page: PageSummary) {
    if (finished.current) return;
    finished.current = true;
    setEditedId(null);
    const newTitle = draft.trim();
    if (newTitle !== page.title.trim()) void store.rename(page.id, newTitle);
  }

  function drop(target: NonNullable<typeof dropTarget>) {
    const sourceId = draggedId;
    setDraggedId(null);
    setDropTarget(null);
    const source = pageList.find((p) => p.id === sourceId);
    if (!source) return;
    if (target.kind === "row" && target.id === source.id) return;
    const favorite = target.kind === "row" ? pageList.find((p) => p.id === target.id)?.favorite : target.favorites;
    if (favorite === undefined) return;
    // Favorites and other pages share one order: inserting into the full list keeps both sections as they were
    const oldIds = pageList.map((p) => p.id);
    const ids = oldIds.filter((id) => id !== source.id);
    if (target.kind === "row") {
      const i = ids.indexOf(target.id);
      ids.splice(target.after ? i + 1 : i, 0, source.id);
    } else {
      // After the last page of the section; in an empty section the page keeps its place in the order
      const inSection = ids.filter((id) => pageList.find((p) => p.id === id)?.favorite === favorite);
      const last = inSection.at(-1);
      ids.splice(last === undefined ? oldIds.indexOf(source.id) : ids.indexOf(last) + 1, 0, source.id);
    }
    // The other section: favorite and order in one save (move_page)
    if (source.favorite !== favorite) void store.move(ids, source.id, favorite);
    else if (ids.join(",") !== oldIds.join(",")) void store.reorder(ids);
  }

  const favorites = pageList.filter((p) => p.favorite);
  const others = pageList.filter((p) => !p.favorite);
  const newPage = () => window.dispatchEvent(new Event("rhytm:new-page"));

  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const isActiveWithSubpages = (page: PageSummary) => [page.id, ...page.children].some((id) => isActive(`/strony/${id}`));
  // The trash is under /ustawienia but has its own item
  const settingsActive = isActive("/ustawienia") && !isActive("/ustawienia/kosz");
  const itemClass = (active: boolean) => cn(ITEM, active ? ACTIVE_ITEM : PLAIN_ITEM);
  const railClass = (active: boolean) =>
    cn(
      RAIL_ITEM,
      active ? "bg-black/5 text-foreground" : "text-[rgba(24,24,27,.68)] hover:bg-black/[.04] hover:text-foreground",
    );
  const countOf = (key: string) => {
    const count = (counts as Record<string, number | string | undefined>)[key];
    if (key !== "nawyki" || typeof count !== "string") return count;
    // The server counts "done/due", so a check that has not come back from it yet is added here
    const [done, due] = count.split("/").map(Number);
    const unsaved = habitRows.reduce((n, h) => n + Number(isDone(h)) - Number(h.doneToday), 0);
    return `${Math.min(due, Math.max(0, done + unsaved))}/${due}`;
  };
  const moneyIndex = NAV_MODULES.findIndex((m) => m.key === "pieniadze");
  const topModules = [...NAV_MODULES.slice(0, moneyIndex), ...(assistant ? [CHAT_ITEM] : [])];
  const onAccount = (key: string) => !(MODULE_KEYS as string[]).includes(key) || (modules as string[]).includes(key);
  const accountModules = NAV_MODULES.slice(moneyIndex).filter((m) => onAccount(m.key));

  if (collapsed) {
    return (
      <Sidebar collapsible="icon" className="border-border-soft">
        <nav
          aria-label="Główna nawigacja (zwinięta)"
          // A low window still scrolls the rail, but without a scrollbar, which looked like extra buttons at the bottom
          className="flex h-full flex-col items-center gap-0.5 overflow-x-hidden overflow-y-auto bg-panel px-2.5 py-2 text-foreground [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <SidebarHeader className="items-center gap-0.5 p-0">
            <span className="grid h-10 flex-none place-items-center">
              <RhytmLogo size={16} />
            </span>
            <SidebarMenu className="items-center">
              <SidebarMenuItem>
                <SidebarMenuButton
                  type="button"
                  onClick={() => openSearch()}
                  aria-label="Szukaj"
                  tooltip={`Szukaj · ${mac ? "⌘K" : "Ctrl K"}`}
                  className={cn(railClass(false), "cursor-pointer border-0 bg-transparent")}
                >
                  <Search size={16} aria-hidden="true" />
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarHeader>
          <SidebarSeparator className={RAIL_SEPARATOR} />
          <SidebarContent className="flex-none items-center gap-0.5 overflow-visible group-data-[collapsible=icon]:overflow-visible">
            <SidebarMenu className="items-center gap-0.5">
              {[...topModules, ...accountModules].map((m) => (
                <SidebarMenuItem key={m.key}>
                  <SidebarMenuButton asChild tooltip={m.label} className={railClass(isActive(m.href))}>
                    <Link href={m.href} aria-label={m.label} aria-current={isActive(m.href) ? "page" : undefined}>
                      <m.icon size={16} aria-hidden="true" />
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
            <SidebarSeparator className={RAIL_SEPARATOR} />
            <SidebarMenu className="items-center gap-0.5">
              {[...favorites, ...others].map((page) => {
                const href = `/strony/${page.id}`;
                const title = page.title.trim() === "" ? "Nowa strona" : page.title;
                return (
                  <SidebarMenuItem key={page.id}>
                    <SidebarMenuButton asChild tooltip={title} className={railClass(isActiveWithSubpages(page))}>
                      <Link href={href} aria-label={title} aria-current={isActiveWithSubpages(page) ? "page" : undefined}>
                        <PageIcon icon={page.icon} pageColor={page.color} size={16} />
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
              <SidebarMenuItem>
                <SidebarMenuButton
                  type="button"
                  onClick={newPage}
                  aria-label="Nowa strona"
                  tooltip="Nowa strona"
                  className={cn(railClass(false), "cursor-pointer border-0 bg-transparent")}
                >
                  <Plus size={16} aria-hidden="true" />
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarContent>
          <span className="min-h-6 flex-1" />
          <SidebarFooter className="items-center gap-0.5 p-0">
            <SidebarMenu className="items-center gap-0.5">
              <SidebarMenuItem>
                <HelpMenu email={user.email} compact />
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton asChild tooltip="Ustawienia" className={railClass(settingsActive)}>
                  <Link
                    href="/ustawienia/ogolne"
                    aria-label="Ustawienia"
                    aria-current={settingsActive ? "page" : undefined}
                  >
                    <Settings size={16} aria-hidden="true" />
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
            <AccountPopover user={user} compact />
          </SidebarFooter>
        </nav>
      </Sidebar>
    );
  }

  const row = (page: PageSummary) => {
    const href = `/strony/${page.id}`;
    const title = page.title.trim() === "" ? "Nowa strona" : page.title;
    return (
      <SidebarMenuItem
        key={page.id}
        className={cn(
          // A named group: the sidebar itself has the group class, so hovering it would show every menu button
          "group/page relative rounded-[8px]",
          dropTarget?.kind === "row" &&
            dropTarget.id === page.id &&
            draggedId !== page.id &&
            (dropTarget.after ? "shadow-[inset_0_-2px_0_var(--foreground)]" : "shadow-[inset_0_2px_0_var(--foreground)]"),
          draggedId === page.id && "opacity-[.45]",
        )}
        onDragStart={(e) => {
          setDraggedId(page.id);
          if (e.dataTransfer) {
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData("text/plain", page.id);
          }
        }}
        onDragOver={(e) => {
          if (draggedId === null) return;
          e.preventDefault();
          if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
          const box = e.currentTarget.getBoundingClientRect();
          const after = e.clientY > box.top + box.height / 2;
          if (dropTarget?.kind !== "row" || dropTarget.id !== page.id || dropTarget.after !== after) setDropTarget({ kind: "row", id: page.id, after });
        }}
        onDrop={(e) => {
          e.preventDefault();
          drop({ kind: "row", id: page.id, after: dropTarget?.kind === "row" && dropTarget.id === page.id && dropTarget.after });
        }}
        onDragEnd={() => {
          setDraggedId(null);
          setDropTarget(null);
        }}
      >
        {editedId === page.id ? (
          <div className="flex h-8 items-center">
            <input
              autoFocus
              aria-label="Nazwa strony"
              value={draft}
              maxLength={200}
              placeholder="Nowa strona"
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  saveName(page);
                }
                if (e.key === "Escape") {
                  e.preventDefault();
                  finished.current = true;
                  setEditedId(null);
                }
              }}
              onBlur={() => saveName(page)}
              className={cn(FIELD, "border-ring shadow-halo")}
            />
          </div>
        ) : (
          <SidebarMenuButton
            asChild
            // A visible menu button shortens the name so that they do not overlap
            className={cn(
              itemClass(isActiveWithSubpages(page)),
              "group-hover/page:pr-8 group-has-[button:focus-visible]/page:pr-8 group-has-[button[aria-expanded=true]]/page:pr-8",
            )}
          >
            <Link href={href} draggable aria-current={isActiveWithSubpages(page) ? "page" : undefined}>
              <PageIcon icon={page.icon} pageColor={page.color} size={16} />
              <span className="min-w-0 flex-1 truncate">{title}</span>
            </Link>
          </SidebarMenuButton>
        )}
        {editedId !== page.id && (
          <div className="absolute top-1 right-1">
            <PageMenu
              page={page}
              pages={pageList}
              store={store}
              onRename={() => {
                finished.current = false;
                setDraft(page.title);
                setEditedId(page.id);
              }}
              triggerClassName="flex size-6 cursor-pointer items-center justify-center rounded-[8px] border-0 bg-transparent text-foreground opacity-0 outline-none group-hover/page:opacity-100 hover:bg-accent focus-visible:opacity-100 focus-visible:shadow-focus aria-expanded:bg-accent aria-expanded:opacity-100 data-[state=open]:opacity-100 [&_svg]:opacity-80"
            />
          </div>
        )}
      </SidebarMenuItem>
    );
  };

  const endTarget = (favoritesSection: boolean) => ({
    onDragOver: (e: React.DragEvent) => {
      if (draggedId === null) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
      if (dropTarget?.kind !== "end" || dropTarget.favorites !== favoritesSection) setDropTarget({ kind: "end", favorites: favoritesSection });
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      drop({ kind: "end", favorites: favoritesSection });
    },
  });
  const endActive = (favoritesSection: boolean) => dropTarget?.kind === "end" && dropTarget.favorites === favoritesSection;
  const endStrip = (favoritesSection: boolean) =>
    draggedId !== null && (
      <div
        {...endTarget(favoritesSection)}
        data-testid={`end-${favoritesSection ? "favorites" : "pages"}`}
        className={cn("h-3 rounded-md", endActive(favoritesSection) && "shadow-[inset_0_2px_0_var(--foreground)]")}
      />
    );

  const item = (href: string, content: React.ReactNode, className?: string, active = isActive(href)) => (
    <SidebarMenuItem>
      <SidebarMenuButton asChild className={className ?? itemClass(active)}>
        <Link href={href} aria-current={active ? "page" : undefined}>
          {content}
        </Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );

  return (
    <Sidebar collapsible="icon" className="border-border-soft">
      <nav aria-label="Główna nawigacja" className="flex h-full flex-col bg-white px-2 py-3 text-sm text-foreground">
        <SidebarHeader className="gap-0 p-0">
          <div className="flex h-11 items-center gap-2 pr-1 pl-2">
            <RhytmLogo size={26} withWordmark className="mr-auto" />
          </div>

          <button
            type="button"
            onClick={() => openSearch()}
            className="mt-2 mb-2.5 flex h-[34px] flex-none cursor-pointer items-center gap-2 rounded-[8px] border border-[#ececef] bg-white px-2.5 text-left text-sm text-muted-foreground outline-none hover:bg-[#f4f4f5] focus-visible:shadow-focus"
          >
            <Search size={16} aria-hidden="true" />
            <span className="flex-1">Szukaj</span>
            <Kbd>{mac ? "⌘K" : "Ctrl K"}</Kbd>
          </button>
        </SidebarHeader>

        {/* overflow-auto clips the active ring and focus; a negative margin with padding gives them room */}
        <SidebarContent className="-mx-2 -mt-1 gap-[3px] px-2 pt-1">
          <SidebarMenu className="gap-[3px]">
            {topModules.map(({ key, label, href, icon: Icon }) => (
              <React.Fragment key={key}>
                {item(
                  href,
                  <>
                    <Icon size={16} aria-hidden="true" />
                    <span>{label}</span>
                    {countOf(key) !== undefined && (
                      <>
                        {" "}
                        <span className={COUNT}>{countOf(key)}</span>
                      </>
                    )}
                  </>,
                )}
              </React.Fragment>
            ))}
          </SidebarMenu>

          {habits !== null && (
          <SidebarGroup className="gap-[3px] p-0">
            <SidebarGroupLabel className={cn(GROUP_LABEL, GROUP_RESET, "pt-4 pr-1 pb-1 pl-2")}>
              Przypięte nawyki
              <span className={cn(COUNT, "mr-1")}>{`${doneCount}/${scheduled.length}`}</span>
              {habitList.length > 0 && (
                <DropdownMenu modal={false}>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="xs"
                      icon
                      aria-label="Przypnij nawyk"
                      title="Przypnij nawyk"
                      className="text-muted-foreground aria-expanded:bg-black/[.06] aria-expanded:text-foreground"
                    >
                      <Plus size={14} aria-hidden="true" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="max-h-72 w-56 rounded-[8px] p-1">
                    {/* preventDefault keeps the list open */}
                    {habitList.map((h) => (
                      <DropdownMenuCheckboxItem
                        key={h.id}
                        checked={isPinned(h)}
                        onSelect={(e) => {
                          e.preventDefault();
                          pin(h, !isPinned(h));
                        }}
                        className="h-8 justify-between rounded-[4px] pl-2 text-[13px] [&>span:first-child]:hidden"
                      >
                        <span className="min-w-0 truncate">{h.name}</span>
                        <Check size={14} aria-hidden="true" className={cn("flex-none text-[#3f7350]", !isPinned(h) && "invisible")} />
                      </DropdownMenuCheckboxItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </SidebarGroupLabel>
            <SidebarMenu className="gap-[3px]">
              {habitList.length === 0 && (
                <SidebarMenuItem>
                  <SidebarMenuButton asChild className={cn(ITEM, PLAIN_ITEM, "text-muted-foreground")}>
                    <Link href="/nawyki">
                      <Plus size={16} aria-hidden="true" />
                      <span>Dodaj pierwszy nawyk</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              )}
              {habitRows.map((h) => (
                <SidebarMenuItem key={h.id}>
                  <div className="flex h-[30px] items-center gap-2 rounded-[8px] pr-2 pl-3 text-[13px] text-[#3f3f46] hover:bg-[#f4f4f5]">
                    <Checkbox
                      aria-label={`Odhacz: ${h.name}`}
                      checked={isDone(h)}
                      disabled={!h.scheduledToday}
                      title={!h.scheduledToday ? "Dziś nie wypada" : isDone(h) ? "Zrobione dziś" : "Do zrobienia dziś"}
                      onCheckedChange={(v) => void check(h, v === true)}
                      className={cn(
                        "size-4 flex-none data-[state=checked]:border-[#3f7350] data-[state=checked]:bg-[#3f7350] data-[state=checked]:text-white",
                        !h.scheduledToday && "border-dashed",
                      )}
                    />
                    <Link href={`/nawyki/${h.id}`} className="min-w-0 flex-1 truncate text-inherit no-underline hover:text-foreground hover:underline">
                      {h.name}
                    </Link>
                    {h.scheduledToday ? (
                      <span className="flex flex-none items-center gap-0.5 font-mono text-xs font-medium text-[#52525b] tabular-nums">
                        <Flame size={11} aria-hidden="true" />
                        <span aria-label={`Seria: ${h.streak ?? "brak danych"}`}>{h.streak ?? "–"}</span>
                      </span>
                    ) : (
                      <span className="flex-none font-mono text-xs text-muted-foreground">nie dziś</span>
                    )}
                  </div>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroup>
          )}

          <div
            className="flex flex-col gap-0.5"
            onDragLeave={(e) => {
              const nextTarget = e.relatedTarget as Node | null;
              if (nextTarget === null || !e.currentTarget.contains(nextTarget)) setDropTarget(null);
            }}
          >
            {(favorites.length > 0 || draggedId !== null) && (
              <SidebarGroup className="gap-0.5 p-0">
                <SidebarGroupLabel {...endTarget(true)} className={cn(GROUP_LABEL, GROUP_RESET, "px-2 pt-4 pb-1")}>
                  Ulubione
                </SidebarGroupLabel>
                <SidebarMenu className="gap-0.5">{favorites.map(row)}</SidebarMenu>
                {favorites.length === 0 ? (
                  <div
                    {...endTarget(true)}
                    data-testid="favorites-drop"
                    className={cn(
                      "mx-1 rounded-md border border-dashed bg-muted px-2 py-2 text-center text-xs text-muted-foreground",
                      endActive(true) ? "border-primary bg-muted" : "border-border-strong",
                    )}
                  >
                    Upuść tutaj, aby dodać do ulubionych
                  </div>
                ) : (
                  endStrip(true)
                )}
              </SidebarGroup>
            )}

            <SidebarGroup className="gap-0.5 p-0">
              <SidebarGroupLabel className={cn(GROUP_LABEL, GROUP_RESET, "justify-between pt-4 pr-1 pb-1 pl-2")}>
                <SectionToggle id="sidebar-modules" open={!closed.includes("moduly")} onToggle={() => toggleSection("moduly")}>
                  Moduły
                </SectionToggle>
                <AddModuleMenu modules={modules} plan={plan} />
              </SidebarGroupLabel>
              <SectionList id="sidebar-modules" open={!closed.includes("moduly")}>
                <SidebarMenu className="gap-0.5">
                  {accountModules.map((m) => {
                    const removableKey = MODULE_KEYS.find((k) => k === m.key);
                    return (
                      <SidebarMenuItem key={m.key} className="group/module relative">
                        <SidebarMenuButton asChild className={itemClass(isActive(m.href))}>
                          <Link href={m.href} aria-current={isActive(m.href) ? "page" : undefined}>
                            <m.icon size={16} aria-hidden="true" />
                            <span>{m.label}</span>
                            {countOf(m.key) !== undefined && (
                              <>
                                {" "}
                                <span
                                  className={cn(
                                    COUNT,
                                    removableKey && "group-hover/module:invisible group-has-[button:focus-visible]/module:invisible group-has-[button[aria-expanded=true]]/module:invisible",
                                  )}
                                >
                                  {countOf(m.key)}
                                </span>
                              </>
                            )}
                          </Link>
                        </SidebarMenuButton>
                        {removableKey && (
                          <div className="absolute top-1 right-1">
                            <ModuleMenu
                              moduleKey={removableKey}
                              label={m.label}
                              modules={modules}
                              plan={plan}
                              className="flex size-6 cursor-pointer items-center justify-center rounded-[8px] border-0 bg-transparent text-foreground opacity-0 outline-none group-hover/module:opacity-100 hover:bg-accent focus-visible:opacity-100 focus-visible:shadow-focus aria-expanded:bg-accent aria-expanded:opacity-100"
                            />
                          </div>
                        )}
                      </SidebarMenuItem>
                    );
                  })}
                </SidebarMenu>
              </SectionList>
            </SidebarGroup>

            <SidebarGroup className="gap-0.5 p-0">
              <SidebarGroupLabel
                {...endTarget(false)}
                className={cn(GROUP_RESET, "justify-between pt-4 pr-1 pb-1 pl-2")}
              >
                <SectionToggle id="sidebar-pages" open={!closed.includes("strony")} onToggle={() => toggleSection("strony")}>
                  Strony
                </SectionToggle>
                <Button
                  variant="ghost"
                  size="xs"
                  icon
                  aria-label="Nowa strona"
                  title="Nowa strona"
                  className="text-muted-foreground"
                  onClick={newPage}
                >
                  <Plus size={14} aria-hidden="true" />
                </Button>
              </SidebarGroupLabel>
              <SectionList id="sidebar-pages" open={!closed.includes("strony")}>
                <SidebarMenu className="gap-0.5">{others.map(row)}</SidebarMenu>
                {endStrip(false)}
              </SectionList>
            </SidebarGroup>
          </div>

          <div className="min-h-6 flex-1" />
        </SidebarContent>

        <SidebarFooter className="gap-[3px] p-0">
          <SidebarMenu className="gap-[3px]">
            <SidebarMenuItem>
              <HelpMenu email={user.email} />
            </SidebarMenuItem>
            {/* Leads straight to the general tab, but every /ustawienia subpage marks it active */}
            {item(
              "/ustawienia/ogolne",
              <>
                <Settings size={16} aria-hidden="true" />
                <span>Ustawienia</span>
              </>,
              undefined,
              settingsActive,
            )}
            {item(
              "/ustawienia/kosz",
              <>
                <Trash2 size={16} aria-hidden="true" />
                <span>Kosz</span>
              </>,
              cn(
                ITEM,
                "text-[#b91c1c] hover:text-[#b91c1c] active:text-[#b91c1c]",
                isActive("/ustawienia/kosz") ? ACTIVE_BACKGROUND : "hover:bg-[#fef2f2]",
              ),
            )}
          </SidebarMenu>
          <AccountPopover user={user} plan={plan} />
        </SidebarFooter>
      </nav>
    </Sidebar>
  );
}
