"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Ellipsis,
  Pencil,
  Smile,
  Star,
  Trash2,
} from "lucide-react";

import {
  ActionPopover,
  MENU_ITEM,
  MENU_ITEM_DANGER,
  MENU_SEPARATOR,
} from "@/components/controls";
import { cn } from "@/lib/utils";
import { DeletePageDialog } from "./delete-page-dialog";
import { IconPicker } from "./icon-picker";
import { formatIcon, parseIcon } from "./icons";
import type { PageSummary } from "./load-pages";
import type { PagesStore } from "./use-pages-store";

const SHORTCUT = "ml-auto text-xs tracking-[0.06em] text-muted-foreground";

// Moving up and down works next to dragging (WCAG 2.5.7). `pages` is the whole list in order, `store` holds the
// optimistic changes.
export function PageMenu({
  page,
  pages,
  store,
  onRename,
  triggerClassName,
}: {
  page: PageSummary;
  pages: PageSummary[];
  store: PagesStore;
  onRename: () => void;
  triggerClassName?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = React.useState(false);
  const [view, setView] = React.useState<"menu" | "icons">("menu");
  const [deleting, setDeleting] = React.useState(false);
  const menuButton = React.useRef<HTMLButtonElement>(null);

  const title = page.title.trim() === "" ? "Nowa strona" : page.title;
  // Moving up and down stays within the section (favorites or the rest)
  const section = pages.filter((p) => p.favorite === page.favorite);
  const index = section.findIndex((p) => p.id === page.id);

  function changeOpen(next: boolean) {
    setOpen(next);
    if (!next) setView("menu");
  }

  function move(direction: -1 | 1) {
    const neighbor = section[index + direction];
    if (index < 0 || neighbor === undefined) return;
    // Swaps with the neighbor from the same section in the full page order
    const ids = pages.map((p) => p.id);
    const a = ids.indexOf(page.id);
    const b = ids.indexOf(neighbor.id);
    [ids[a], ids[b]] = [ids[b], ids[a]];
    void store.reorder(ids);
  }

  const icons = {
    name: <Pencil size={16} aria-hidden="true" className="flex-none text-muted-foreground" />,
    icon: <Smile size={16} aria-hidden="true" className="flex-none text-muted-foreground" />,
    more: <ChevronRight size={14} aria-hidden="true" className="flex-none text-muted-foreground" />,
    favorites: <Star size={16} aria-hidden="true" className="flex-none text-muted-foreground" />,
    remove: <Trash2 size={16} aria-hidden="true" className="flex-none" />,
  };

  const content =
    view === "icons" ? (
      <IconPicker
        // An icon from before 16.12.2026 has no stored color: it gets the one closest to the page color
        value={formatIcon(parseIcon(page.icon, page.color))}
        onPick={(icon, options) => {
          if (!options?.keepOpen) changeOpen(false);
          if (icon !== page.icon) void store.setIcon(page.id, icon);
        }}
        onClose={() => changeOpen(false)}
      />
    ) : (
      <div role="menu" aria-label={`Strona ${title}`}>
        <button
          type="button"
          role="menuitem"
          className={MENU_ITEM}
          onClick={() => {
            changeOpen(false);
            onRename();
          }}
        >
          {icons.name}
          <span className="flex-1">Zmień nazwę</span>
          <span className={SHORTCUT}>F2</span>
        </button>
        <button
          type="button"
          role="menuitem"
          className={MENU_ITEM}
          onClick={() => setView("icons")}
        >
          {icons.icon}
          <span className="flex-1">Zmień ikonę</span>
          {icons.more}
        </button>
        <button
          type="button"
          role="menuitem"
          className={MENU_ITEM}
          onClick={() => {
            changeOpen(false);
            void store.setFavorite(page.id, !page.favorite);
          }}
        >
          {/* The star is only an icon (aria-hidden), so the item name has no "★" */}
          {icons.favorites}
          <span className="flex-1">
            {page.favorite ? "Usuń z ulubionych" : "Dodaj do ulubionych"}
          </span>
        </button>
        {(
          [
            ["Przenieś w górę", ChevronUp, -1, index <= 0],
            ["Przenieś w dół", ChevronDown, 1, index < 0 || index >= section.length - 1],
          ] as const
        ).map(([name, Icon, direction, disabled]) => (
          <button
            key={name}
            type="button"
            role="menuitem"
            // aria-disabled instead of disabled: the item stays in the keyboard order
            aria-disabled={disabled}
            className={cn(MENU_ITEM, "aria-disabled:cursor-not-allowed aria-disabled:opacity-50")}
            onClick={() => {
              if (disabled) return;
              changeOpen(false);
              move(direction);
            }}
          >
            <Icon size={16} aria-hidden="true" className="flex-none text-muted-foreground" />
            <span className="flex-1">{name}</span>
          </button>
        ))}
        <div className={MENU_SEPARATOR} />
        <button
          type="button"
          role="menuitem"
          className={cn(MENU_ITEM, MENU_ITEM_DANGER)}
          onClick={() => {
            // The item disappears with the menu, so the dialog returns focus to this button
            menuButton.current?.focus();
            changeOpen(false);
            setDeleting(true);
          }}
        >
          {icons.remove}
          <span className="flex-1">Usuń stronę</span>
        </button>
      </div>
    );

  const button = (
    <button
      ref={menuButton}
      type="button"
      aria-label={`Menu strony ${title}`}
      aria-haspopup="menu"
      aria-expanded={open}
      className={
        triggerClassName ??
        "flex size-6 cursor-pointer items-center justify-center rounded-[8px] border-0 bg-transparent text-foreground outline-none hover:bg-accent focus-visible:shadow-focus aria-expanded:bg-accent"
      }
    >
      <Ellipsis size={16} aria-hidden="true" />
    </button>
  );

  return (
    <>
      <ActionPopover
        trigger={button}
        open={open}
        onOpenChange={changeOpen}
        width={view === "icons" ? undefined : 240}
        className={view === "menu" ? "p-1" : "border-0 bg-transparent p-0 shadow-none"}
        ariaLabel={`Menu strony ${title}`}
      >
        {content}
      </ActionPopover>
      <DeletePageDialog
        page={page}
        open={deleting}
        onOpenChange={setDeleting}
        // The deleted page is open: go to /dzis before the response arrives. Navigation pushes the pending action out
        // of the router queue, so the refreshed route (404 of the deleted page) does not show
        onDeleteStart={() => {
          // Subpages go to the trash with the page
          if ([page.id, ...page.children].some((id) => pathname === `/strony/${id}`)) router.replace("/dzis");
        }}
        onDeleted={() => store.removeLocal(page.id)}
      />
    </>
  );
}
