"use client";

import * as React from "react";
import type { LucideIcon } from "lucide-react";
import { Search, Upload } from "lucide-react";
import { RadioGroup, Tabs } from "radix-ui";

import { cn } from "@/lib/utils";
import { formatIcon, ICON_COLORS, parseIcon } from "./icons";
import { listOwnIcons, OWN_ICON_ACCEPT, uploadOwnIcon } from "./own-icons";
import { PageIcon } from "./page-icon";
import { normalizeQuery, ICON_KEYWORDS, RECOMMENDED_ICONS, searchIcons } from "./page-icons";
import { recentIcons, rememberIcon } from "./recent-icons";

// `id` is a Lucide name or an emoji character
type Tile = { id: string; label: string; Icon?: LucideIcon };
type Emoji = { name: string; emoji: { id: string; label: string; keywords: string }[] }[];

// The whole Lucide set and the emoji load once, when their tab is first opened
let allLucide: Record<string, LucideIcon> | null = null;
let allEmoji: Emoji | null = null;

const TAB =
  "h-8 cursor-pointer rounded-[6px] border-0 bg-transparent px-2.5 text-[13.5px] font-medium text-[#52525b] outline-none hover:bg-black/[.04] focus-visible:shadow-focus data-[state=active]:bg-black/[.06] data-[state=active]:text-foreground";
const BUTTON =
  "grid cursor-pointer place-items-center rounded-[6px] border-0 bg-transparent p-0 outline-none hover:bg-black/5 focus-visible:shadow-[inset_0_0_0_2px_#3f7350] aria-pressed:bg-black/[.08] aria-pressed:shadow-[inset_0_0_0_1px_#18181b]";
const SCROLLABLE = "min-h-0 flex-1 overflow-y-auto px-2.5 pb-2.5";
const HEADER = "flex h-[38px] items-end px-1.5 pb-1.5 font-mono text-[11px] leading-5 tracking-[.06em] text-[#6b6b73] uppercase";
const EMPTY = "m-0 px-4 py-3 text-[13px] text-[#52525b]";

// A 372 × 352 px popover with its own frame and shadow; its place comes from the Popover of the caller (PopoverContent
// without a frame, background or padding). `value` and the result use the format from icons.ts. `keepOpen`: a color
// change of the current icon, after which the popover should stay open.
export function IconPicker({
  value,
  onPick,
  onClose,
}: {
  value: string;
  onPick: (icon: string, options?: { keepOpen: boolean }) => void;
  onClose?: () => void;
}) {
  const current = parseIcon(value);
  const [tab, setTab] = React.useState(current?.kind ?? "lucide");
  const [pickedColor, setPickedColor] = React.useState(0);
  const color = current?.kind === "lucide" ? current.color : pickedColor;
  const [error, setError] = React.useState("");
  const [uploading, setUploading] = React.useState(false);

  // Initial focus: the search field, or the popover itself on the own icons tab, so that Ctrl+V works at once
  const panel = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    (panel.current?.querySelector<HTMLElement>("input[type=text]") ?? panel.current)?.focus({ preventScroll: true });
  }, []);

  async function upload(file: File | undefined) {
    if (!file || uploading) return;
    setTab("own");
    setError("");
    setUploading(true);
    const result = await uploadOwnIcon(file);
    setUploading(false);
    if (result.ok) onPick(formatIcon({ kind: "own", path: result.path }));
    else setError(result.message);
  }

  return (
    <div
      ref={panel}
      role="group"
      aria-label="Ikona"
      tabIndex={-1}
      className="box-border flex h-[352px] w-[372px] flex-col rounded-[10px] border border-black/[.07] bg-white bg-clip-padding text-sm leading-5 text-foreground shadow-[0_12px_28px_-6px_rgba(0,0,0,.16)] outline-none"
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !onClose) return;
        e.stopPropagation();
        onClose();
      }}
      onPaste={(e) => {
        if (!e.clipboardData.files.length) return;
        e.preventDefault();
        void upload(e.clipboardData.files[0]);
      }}
    >
      <Tabs.Root
        value={tab}
        onValueChange={(next) => {
          setTab(next as typeof tab);
          setError("");
        }}
        className="flex min-h-0 flex-1 flex-col"
      >
        <div className="flex items-center gap-0.5 border-b border-black/[.07] px-2 py-1.5">
          <Tabs.List aria-label="Rodzaj ikony" className="flex gap-0.5">
            <Tabs.Trigger value="lucide" className={TAB}>Ikony</Tabs.Trigger>
            <Tabs.Trigger value="emoji" className={TAB}>Emoji</Tabs.Trigger>
            <Tabs.Trigger value="own" className={TAB}>Własna</Tabs.Trigger>
          </Tabs.List>
          {value && (
            <button type="button" onClick={() => onPick("")} className={cn(TAB, "ml-auto font-normal")}>
              Usuń ikonę
            </button>
          )}
        </div>

        <Tabs.Content value="lucide" tabIndex={-1} className="flex min-h-0 flex-1 flex-col outline-none">
          <Lucide
            selected={current?.kind === "lucide" ? current.name : null}
            color={color}
            onColor={(color) => {
              setPickedColor(color);
              if (current?.kind === "lucide") onPick(formatIcon({ ...current, color }), { keepOpen: true });
            }}
            onPick={(name) => {
              rememberIcon("lucide", name);
              onPick(formatIcon({ kind: "lucide", name, color }));
            }}
          />
        </Tabs.Content>
        <Tabs.Content value="emoji" tabIndex={-1} className="flex min-h-0 flex-1 flex-col outline-none">
          <EmojiTab
            selected={current?.kind === "emoji" ? current.char : null}
            onPick={(char) => {
              rememberIcon("emoji", char);
              onPick(formatIcon({ kind: "emoji", char }));
            }}
          />
        </Tabs.Content>
        <Tabs.Content value="own" tabIndex={-1} className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-3 outline-none">
          <label
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void upload(e.dataTransfer.files[0]);
            }}
            className="relative flex flex-none cursor-pointer flex-col items-center gap-1 rounded-[8px] border border-dashed border-[#c4c4cc] p-5 text-sm text-[#52525b] focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#3f7350] hover:bg-[#fafaf8]"
          >
            <Upload size={18} aria-hidden="true" />
            <span aria-live="polite">
              {uploading ? "Wgrywam ikonę…" : <><b className="font-medium text-[#2f5239]">Wybierz plik</b>, przeciągnij albo wklej</>}
            </span>
            <small className="text-[12.5px] text-[#6b6b73]">PNG, JPG, WebP, SVG · do 1 MB</small>
            <input
              type="file"
              accept={OWN_ICON_ACCEPT}
              aria-label="Plik ikony"
              className="absolute size-px opacity-0"
              onChange={(e) => {
                void upload(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
          {error && <span role="alert" className="text-[13px] text-[#b42318]">{error}</span>}
          <OwnIcons selected={current?.kind === "own" ? current.path : null} onPick={(path) => onPick(formatIcon({ kind: "own", path }))} />
        </Tabs.Content>
      </Tabs.Root>
    </div>
  );
}

function SearchField({ label, placeholder, query, onChange }: { label: string; placeholder: string; query: string; onChange: (query: string) => void }) {
  return (
    <label className="flex h-[34px] min-w-0 flex-1 items-center gap-2 rounded-[8px] border border-black/10 px-2.5 text-[#6b6b73] focus-within:border-ring focus-within:shadow-halo">
      <Search size={14} aria-hidden="true" className="flex-none" />
      <input
        type="text"
        value={query}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={label}
        className="w-0 min-w-0 flex-1 border-0 bg-transparent p-0 font-[inherit] text-[13.5px] text-foreground outline-none placeholder:text-[#6b6b73]"
      />
    </label>
  );
}

// 9 columns of 38 px in packs of 6 rows: the browser lays out and paints only the packs on screen (content-visibility),
// and React does not render them again on a color change. The parent handles the click through `data-id`.
const TilePack = React.memo(function TilePack({ tiles, selected }: { tiles: Tile[]; selected: string | null }) {
  return (
    <div
      className="grid auto-rows-[38px] grid-cols-9"
      style={{ contentVisibility: "auto", containIntrinsicSize: `auto ${Math.ceil(tiles.length / 9) * 38}px` }}
    >
      {tiles.map(({ id, label, Icon }) => (
        <button key={id} type="button" data-id={id} aria-pressed={id === selected} aria-label={label} title={label} className={BUTTON}>
          {Icon ? (
            <Icon size={20} strokeWidth={2} aria-hidden="true" />
          ) : (
            <span aria-hidden="true" className="text-[20px] leading-6" style={{ fontFamily: "Segoe UI Emoji, Apple Color Emoji, Noto Color Emoji, sans-serif" }}>
              {id}
            </span>
          )}
        </button>
      ))}
    </div>
  );
});

function Recent({ kind, ids, name, selected }: { kind: "lucide" | "emoji"; ids: string[]; name: (id: string) => string; selected: string | null }) {
  return (
    <section aria-label="Ostatnie">
      <div aria-hidden="true" className={HEADER}>Ostatnie</div>
      <div className="grid auto-rows-[38px] grid-cols-9">
        {ids.map((id) => (
          <button key={id} type="button" data-id={id} aria-pressed={id === selected} aria-label={name(id)} title={name(id)} className={BUTTON}>
            <PageIcon icon={`${kind}:${id}`} size={kind === "emoji" ? 24 : 20} color="currentColor" />
          </button>
        ))}
      </div>
    </section>
  );
}

const toPacks = (tiles: Tile[]) => Array.from({ length: Math.ceil(tiles.length / 54) }, (_, i) => tiles.slice(i * 54, (i + 1) * 54));
const clickedTile = (e: React.MouseEvent) => (e.target as HTMLElement).closest<HTMLElement>("[data-id]")?.dataset.id;

const KEYWORDS = new Map(ICON_KEYWORDS);
const iconLabel = (id: string) => KEYWORDS.get(id)?.split(" ")[0] ?? id;

function Lucide({ selected, color, onColor, onPick }: { selected: string | null; color: number; onColor: (color: number) => void; onPick: (name: string) => void }) {
  const [query, setQuery] = React.useState("");
  const deferredQuery = React.useDeferredValue(query);
  // Recommended icons show at once; the rest of the set (about 2000) arrives after one chunk loads
  const [iconSet, setIconSet] = React.useState(allLucide ?? RECOMMENDED_ICONS);
  React.useEffect(() => {
    if (allLucide) return;
    let active = true;
    Promise.all([import("lucide-react"), import("lucide-react/dynamic")])
      .then(([{ icons }, { iconNames }]) => {
        // The recorded name "book-open" is the component BookOpen; old names of the same icon have no component and
        // drop out
        const pairs = iconNames.map((n) => [n, (icons as Record<string, LucideIcon>)[n.replace(/(^|-)(\w)/g, (_, _k, letter: string) => letter.toUpperCase())]] as const);
        allLucide = { ...RECOMMENDED_ICONS, ...Object.fromEntries(pairs.filter(([, icon]) => icon)) };
        if (active) setIconSet(allLucide);
      })
      // Offline the recommended ones stay
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Also at the next opening the popover appears at once with the recommended ones, and 2000 icons are drawn in the
  // background
  const deferredIcons = React.useDeferredValue(iconSet, RECOMMENDED_ICONS);

  const [recent] = React.useState(() => recentIcons("lucide"));

  const packs = React.useMemo(() => toPacks(searchIcons(deferredQuery, Object.keys(deferredIcons)).map((id) => ({ id, label: iconLabel(id), Icon: deferredIcons[id] }))), [deferredQuery, deferredIcons]);

  return (
    <>
      <div className="flex items-center gap-2.5 px-3 pt-2.5 pb-2">
        <SearchField label="Szukaj ikony" placeholder="Szukaj, np. dom" query={query} onChange={setQuery} />
        <RadioGroup.Root aria-label="Kolor ikony" orientation="horizontal" value={String(color)} onValueChange={(k) => onColor(Number(k))} className="flex">
          {ICON_COLORS.map(({ color, name }, i) => (
            <RadioGroup.Item key={color} value={String(i)} aria-label={name} title={name} className="group/color grid h-7 w-6 cursor-pointer place-items-center rounded-[6px] border-0 bg-transparent p-0 outline-none focus-visible:shadow-focus">
              <span className="size-3.5 rounded-full group-data-[state=checked]/color:shadow-[0_0_0_2px_#fff,0_0_0_3.5px_#18181b]" style={{ background: color }} />
            </RadioGroup.Item>
          ))}
        </RadioGroup.Root>
      </div>
      {packs.length ? (
        <div
          key={deferredQuery}
          className={SCROLLABLE}
          style={{ color: ICON_COLORS[color].color }}
          onClick={(e) => {
            const name = clickedTile(e);
            if (name) onPick(name);
          }}
        >
          {!deferredQuery.trim() && recent.length > 0 && (
            <>
              <Recent kind="lucide" ids={recent} name={iconLabel} selected={selected} />
              <div aria-hidden="true" className={HEADER}>Wszystkie</div>
            </>
          )}
          {packs.map((tiles) => (
            <TilePack key={tiles[0].id} tiles={tiles} selected={tiles.some((k) => k.id === selected) ? selected : null} />
          ))}
        </div>
      ) : (
        <p role="status" className={EMPTY}>Brak ikony dla „{deferredQuery}”. Spróbuj innego słowa albo dodaj własną.</p>
      )}
    </>
  );
}

function EmojiTab({ selected, onPick }: { selected: string | null; onPick: (char: string) => void }) {
  const [query, setQuery] = React.useState("");
  const deferredQuery = React.useDeferredValue(query);
  const [emoji, setEmoji] = React.useState(allEmoji);
  const [error, setError] = React.useState(false);
  const [recent] = React.useState(() => recentIcons("emoji"));
  React.useEffect(() => {
    if (allEmoji) return;
    let active = true;
    import("./emoji-pl.json")
      .then(({ groups }) => {
        allEmoji = groups.map((g) => ({ name: g.name, emoji: g.emoji.map(([id, label, words]) => ({ id, label, keywords: normalizeQuery(`${label} ${words}`) })) }));
        if (active) setEmoji(allEmoji);
      })
      .catch(() => active && setError(true));
    return () => {
      active = false;
    };
  }, []);

  const deferredEmoji = React.useDeferredValue(emoji, null);
  const names = React.useMemo(() => new Map((deferredEmoji ?? []).flatMap((g) => g.emoji.map((e) => [e.id, e.label]))), [deferredEmoji]);
  const shownGroups = React.useMemo(() => {
    const needle = normalizeQuery(deferredQuery);
    return (deferredEmoji ?? []).map((g) => ({ name: g.name, packs: toPacks(g.emoji.filter((e) => e.keywords.includes(needle))) })).filter((g) => g.packs.length);
  }, [deferredQuery, deferredEmoji]);

  return (
    <>
      <div className="flex px-3 pt-2.5 pb-2">
        <SearchField label="Szukaj emoji" placeholder="Szukaj, np. rower" query={query} onChange={setQuery} />
      </div>
      {shownGroups.length > 0 ? (
        <div
          key={deferredQuery}
          className={SCROLLABLE}
          onClick={(e) => {
            const char = clickedTile(e);
            if (char) onPick(char);
          }}
        >
          {!deferredQuery.trim() && recent.length > 0 && <Recent kind="emoji" ids={recent} name={(id) => names.get(id) ?? id} selected={selected} />}
          {shownGroups.map((g) => (
            <section key={g.name} aria-label={g.name}>
              <div aria-hidden="true" className={HEADER}>
                {g.name}
              </div>
              {g.packs.map((tiles) => (
                <TilePack key={tiles[0].id} tiles={tiles} selected={tiles.some((k) => k.id === selected) ? selected : null} />
              ))}
            </section>
          ))}
        </div>
      ) : error ? (
        <p role="alert" className={EMPTY}>Nie udało się wczytać emoji. Sprawdź internet i otwórz okienko jeszcze raz.</p>
      ) : (
        deferredEmoji && <p role="status" className={EMPTY}>Brak emoji dla „{deferredQuery}”. Spróbuj innego słowa.</p>
      )}
    </>
  );
}

function OwnIcons({ selected, onPick }: { selected: string | null; onPick: (path: string) => void }) {
  const [paths, setPaths] = React.useState<string[]>([]);
  React.useEffect(() => {
    let active = true;
    void listOwnIcons().then((found) => active && setPaths(found));
    return () => {
      active = false;
    };
  }, []);
  if (!paths.length) return null;
  return (
    <>
      <span className="text-[13px] font-medium">Twoje ikony</span>
      <div className="flex flex-wrap gap-1">
        {paths.map((path, i) => (
          <button key={path} type="button" aria-label={`Twoja ikona ${i + 1}`} aria-pressed={path === selected} onClick={() => onPick(path)} className={cn(BUTTON, "size-11")}>
            <PageIcon icon={formatIcon({ kind: "own", path })} size={28} />
          </button>
        ))}
      </div>
    </>
  );
}
