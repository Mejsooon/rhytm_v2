"use client";

import * as React from "react";
import type { LucideIcon } from "lucide-react";
import { Search, Upload } from "lucide-react";
import { RadioGroup, Tabs } from "radix-ui";

import { cn } from "@/lib/utils";
import { formatIcon, ICON_COLORS, parseIcon } from "./icons";
import { listOwnIcons, OWN_ICON_ACCEPT, uploadOwnIcon } from "./own-icons";
import { PageIcon } from "./page-icon";
import { bezZnakow, ICON_KEYWORDS, IKONY_POLECANE, searchIcons } from "./page-icons";
import { recentIcons, rememberIcon } from "./recent-icons";

// Jeden przycisk siatki: `id` to nazwa Lucide albo znak emoji
type Kafel = { id: string; label: string; Ikona?: LucideIcon };
type Emoji = { nazwa: string; emoji: { id: string; label: string; szukane: string }[] }[];

// Cały zestaw Lucide i emoji wczytują się raz, przy pierwszym otwarciu swojej zakładki
let calyLucide: Record<string, LucideIcon> | null = null;
let wszystkieEmoji: Emoji | null = null;

const ZAKLADKA =
  "h-8 cursor-pointer rounded-[6px] border-0 bg-transparent px-2.5 text-[13.5px] font-medium text-[#52525b] outline-none hover:bg-black/[.04] focus-visible:shadow-focus data-[state=active]:bg-black/[.06] data-[state=active]:text-foreground";
const PRZYCISK =
  "grid cursor-pointer place-items-center rounded-[6px] border-0 bg-transparent p-0 outline-none hover:bg-black/5 focus-visible:shadow-[inset_0_0_0_2px_#3f7350] aria-pressed:bg-black/[.08] aria-pressed:shadow-[inset_0_0_0_1px_#18181b]";
const PRZEWIJANE = "min-h-0 flex-1 overflow-y-auto px-2.5 pb-2.5";
const NAGLOWEK = "flex h-[38px] items-end px-1.5 pb-1.5 font-mono text-[11px] leading-5 tracking-[.06em] text-[#6b6b73] uppercase";
const BRAK = "m-0 px-4 py-3 text-[13px] text-[#52525b]";

// Okienko ikony (CMIconPicker.dc.html): 372 × 352 px z własną ramką i cieniem; położenie daje Popover tego, kto go używa
// (PopoverContent bez ramki, tła i odstępów). `value` i wynik to zapis z icons.ts.
// `keepOpen`: zmiana koloru obecnej ikony, po której okienko ma zostać otwarte.
export function IconPicker({
  value,
  onPick,
  onClose,
}: {
  value: string;
  onPick: (icon: string, opcje?: { keepOpen: boolean }) => void;
  onClose?: () => void;
}) {
  const obecna = parseIcon(value);
  const [zakladka, setZakladka] = React.useState(obecna?.kind ?? "lucide");
  const [wybranyKolor, setWybranyKolor] = React.useState(0);
  const kolor = obecna?.kind === "lucide" ? obecna.color : wybranyKolor;
  const [blad, setBlad] = React.useState("");
  const [wysylanie, setWysylanie] = React.useState(false);

  // Fokus na starcie: pole szukania, a w „Własnej” samo okienko, żeby Ctrl+V od razu działało
  const panel = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    (panel.current?.querySelector<HTMLElement>("input[type=text]") ?? panel.current)?.focus({ preventScroll: true });
  }, []);

  async function wgraj(plik: File | undefined) {
    if (!plik || wysylanie) return;
    setZakladka("own");
    setBlad("");
    setWysylanie(true);
    const wynik = await uploadOwnIcon(plik);
    setWysylanie(false);
    if (wynik.ok) onPick(formatIcon({ kind: "own", path: wynik.path }));
    else setBlad(wynik.message);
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
        void wgraj(e.clipboardData.files[0]);
      }}
    >
      <Tabs.Root
        value={zakladka}
        onValueChange={(z) => {
          setZakladka(z as typeof zakladka);
          setBlad("");
        }}
        className="flex min-h-0 flex-1 flex-col"
      >
        <div className="flex items-center gap-0.5 border-b border-black/[.07] px-2 py-1.5">
          <Tabs.List aria-label="Rodzaj ikony" className="flex gap-0.5">
            <Tabs.Trigger value="lucide" className={ZAKLADKA}>Ikony</Tabs.Trigger>
            <Tabs.Trigger value="emoji" className={ZAKLADKA}>Emoji</Tabs.Trigger>
            <Tabs.Trigger value="own" className={ZAKLADKA}>Własna</Tabs.Trigger>
          </Tabs.List>
          {value && (
            <button type="button" onClick={() => onPick("")} className={cn(ZAKLADKA, "ml-auto font-normal")}>
              Usuń ikonę
            </button>
          )}
        </div>

        <Tabs.Content value="lucide" tabIndex={-1} className="flex min-h-0 flex-1 flex-col outline-none">
          <Lucide
            wybrana={obecna?.kind === "lucide" ? obecna.name : null}
            kolor={kolor}
            onKolor={(color) => {
              setWybranyKolor(color);
              if (obecna?.kind === "lucide") onPick(formatIcon({ ...obecna, color }), { keepOpen: true });
            }}
            onPick={(name) => {
              rememberIcon("lucide", name);
              onPick(formatIcon({ kind: "lucide", name, color: kolor }));
            }}
          />
        </Tabs.Content>
        <Tabs.Content value="emoji" tabIndex={-1} className="flex min-h-0 flex-1 flex-col outline-none">
          <EmojiTab
            wybrane={obecna?.kind === "emoji" ? obecna.char : null}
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
              void wgraj(e.dataTransfer.files[0]);
            }}
            className="relative flex flex-none cursor-pointer flex-col items-center gap-1 rounded-[8px] border border-dashed border-[#c4c4cc] p-5 text-sm text-[#52525b] focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#3f7350] hover:bg-[#fafaf8]"
          >
            <Upload size={18} aria-hidden="true" />
            <span aria-live="polite">
              {wysylanie ? "Wgrywam ikonę…" : <><b className="font-medium text-[#2f5239]">Wybierz plik</b>, przeciągnij albo wklej</>}
            </span>
            <small className="text-[12.5px] text-[#6b6b73]">PNG, JPG, WebP, SVG · do 1 MB</small>
            <input
              type="file"
              accept={OWN_ICON_ACCEPT}
              aria-label="Plik ikony"
              className="absolute size-px opacity-0"
              onChange={(e) => {
                void wgraj(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
          {blad && <span role="alert" className="text-[13px] text-[#b42318]">{blad}</span>}
          <TwojeIkony wybrana={obecna?.kind === "own" ? obecna.path : null} onPick={(path) => onPick(formatIcon({ kind: "own", path }))} />
        </Tabs.Content>
      </Tabs.Root>
    </div>
  );
}

function Szukaj({ etykieta, podpowiedz, fraza, onZmiana }: { etykieta: string; podpowiedz: string; fraza: string; onZmiana: (fraza: string) => void }) {
  return (
    <label className="flex h-[34px] min-w-0 flex-1 items-center gap-2 rounded-[8px] border border-black/10 px-2.5 text-[#6b6b73] focus-within:border-ring focus-within:shadow-halo">
      <Search size={14} aria-hidden="true" className="flex-none" />
      <input
        type="text"
        value={fraza}
        onChange={(e) => onZmiana(e.target.value)}
        placeholder={podpowiedz}
        aria-label={etykieta}
        className="w-0 min-w-0 flex-1 border-0 bg-transparent p-0 font-[inherit] text-[13.5px] text-foreground outline-none placeholder:text-[#6b6b73]"
      />
    </label>
  );
}

// 9 kolumn po 38 px w paczkach po 6 wierszy: przeglądarka układa i rysuje tylko paczki widoczne na ekranie (content-visibility),
// a React nie renderuje ich ponownie przy zmianie koloru. Klik obsługuje rodzic po `data-id`.
const Paczka = React.memo(function Paczka({ kafle, wybrany }: { kafle: Kafel[]; wybrany: string | null }) {
  return (
    <div
      className="grid auto-rows-[38px] grid-cols-9"
      style={{ contentVisibility: "auto", containIntrinsicSize: `auto ${Math.ceil(kafle.length / 9) * 38}px` }}
    >
      {kafle.map(({ id, label, Ikona }) => (
        <button key={id} type="button" data-id={id} aria-pressed={id === wybrany} aria-label={label} title={label} className={PRZYCISK}>
          {Ikona ? (
            <Ikona size={20} strokeWidth={2} aria-hidden="true" />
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

// Ostatnio wybrane nad całą listą; ikony biorą kolor ustawiony w okienku
function Ostatnie({ rodzaj, ids, nazwa, wybrana }: { rodzaj: "lucide" | "emoji"; ids: string[]; nazwa: (id: string) => string; wybrana: string | null }) {
  return (
    <section aria-label="Ostatnie">
      <div aria-hidden="true" className={NAGLOWEK}>Ostatnie</div>
      <div className="grid auto-rows-[38px] grid-cols-9">
        {ids.map((id) => (
          <button key={id} type="button" data-id={id} aria-pressed={id === wybrana} aria-label={nazwa(id)} title={nazwa(id)} className={PRZYCISK}>
            <PageIcon icon={`${rodzaj}:${id}`} size={rodzaj === "emoji" ? 24 : 20} color="currentColor" />
          </button>
        ))}
      </div>
    </section>
  );
}

const naPaczki = (kafle: Kafel[]) => Array.from({ length: Math.ceil(kafle.length / 54) }, (_, i) => kafle.slice(i * 54, (i + 1) * 54));
const kliknietyKafel = (e: React.MouseEvent) => (e.target as HTMLElement).closest<HTMLElement>("[data-id]")?.dataset.id;

const SLOWA = new Map(ICON_KEYWORDS);
const nazwaIkony = (id: string) => SLOWA.get(id)?.split(" ")[0] ?? id;

function Lucide({ wybrana, kolor, onKolor, onPick }: { wybrana: string | null; kolor: number; onKolor: (kolor: number) => void; onPick: (nazwa: string) => void }) {
  const [fraza, setFraza] = React.useState("");
  const szukana = React.useDeferredValue(fraza);
  // Polecane ikony widać od razu; reszta zestawu (ok. 2000) dochodzi po wczytaniu jednej paczki
  const [ikony, setIkony] = React.useState(calyLucide ?? IKONY_POLECANE);
  React.useEffect(() => {
    if (calyLucide) return;
    let aktualne = true;
    Promise.all([import("lucide-react"), import("lucide-react/dynamic")])
      .then(([{ icons }, { iconNames }]) => {
        // Nazwa z zapisu „book-open” to komponent BookOpen; dawne nazwy tej samej ikony nie mają komponentu i odpadają
        const pary = iconNames.map((n) => [n, (icons as Record<string, LucideIcon>)[n.replace(/(^|-)(\w)/g, (_, _k, z: string) => z.toUpperCase())]] as const);
        calyLucide = { ...IKONY_POLECANE, ...Object.fromEntries(pary.filter(([, ikona]) => ikona)) };
        if (aktualne) setIkony(calyLucide);
      })
      // Bez sieci zostają polecane
      .catch(() => {});
    return () => {
      aktualne = false;
    };
  }, []);

  // Także przy następnym otwarciu okienko pojawia się od razu z polecanymi, a 2000 ikon dorysowuje się w tle
  const zestaw = React.useDeferredValue(ikony, IKONY_POLECANE);

  const [ostatnie] = React.useState(() => recentIcons("lucide"));

  const paczki = React.useMemo(() => naPaczki(searchIcons(szukana, Object.keys(zestaw)).map((id) => ({ id, label: nazwaIkony(id), Ikona: zestaw[id] }))), [szukana, zestaw]);

  return (
    <>
      <div className="flex items-center gap-2.5 px-3 pt-2.5 pb-2">
        <Szukaj etykieta="Szukaj ikony" podpowiedz="Szukaj, np. dom" fraza={fraza} onZmiana={setFraza} />
        <RadioGroup.Root aria-label="Kolor ikony" orientation="horizontal" value={String(kolor)} onValueChange={(k) => onKolor(Number(k))} className="flex">
          {ICON_COLORS.map(({ color, name }, i) => (
            <RadioGroup.Item key={color} value={String(i)} aria-label={name} title={name} className="group/kolor grid h-7 w-6 cursor-pointer place-items-center rounded-[6px] border-0 bg-transparent p-0 outline-none focus-visible:shadow-focus">
              <span className="size-3.5 rounded-full group-data-[state=checked]/kolor:shadow-[0_0_0_2px_#fff,0_0_0_3.5px_#18181b]" style={{ background: color }} />
            </RadioGroup.Item>
          ))}
        </RadioGroup.Root>
      </div>
      {paczki.length ? (
        <div
          key={szukana}
          className={PRZEWIJANE}
          style={{ color: ICON_COLORS[kolor].color }}
          onClick={(e) => {
            const nazwa = kliknietyKafel(e);
            if (nazwa) onPick(nazwa);
          }}
        >
          {!szukana.trim() && ostatnie.length > 0 && (
            <>
              <Ostatnie rodzaj="lucide" ids={ostatnie} nazwa={nazwaIkony} wybrana={wybrana} />
              <div aria-hidden="true" className={NAGLOWEK}>Wszystkie</div>
            </>
          )}
          {paczki.map((kafle) => (
            <Paczka key={kafle[0].id} kafle={kafle} wybrany={kafle.some((k) => k.id === wybrana) ? wybrana : null} />
          ))}
        </div>
      ) : (
        <p role="status" className={BRAK}>Brak ikony dla „{szukana}”. Spróbuj innego słowa albo dodaj własną.</p>
      )}
    </>
  );
}

function EmojiTab({ wybrane, onPick }: { wybrane: string | null; onPick: (znak: string) => void }) {
  const [fraza, setFraza] = React.useState("");
  const szukana = React.useDeferredValue(fraza);
  const [emoji, setEmoji] = React.useState(wszystkieEmoji);
  const [blad, setBlad] = React.useState(false);
  const [ostatnie] = React.useState(() => recentIcons("emoji"));
  React.useEffect(() => {
    if (wszystkieEmoji) return;
    let aktualne = true;
    import("./emoji-pl.json")
      .then(({ grupy }) => {
        wszystkieEmoji = grupy.map((g) => ({ nazwa: g.nazwa, emoji: g.emoji.map(([id, label, slowa]) => ({ id, label, szukane: bezZnakow(`${label} ${slowa}`) })) }));
        if (aktualne) setEmoji(wszystkieEmoji);
      })
      .catch(() => aktualne && setBlad(true));
    return () => {
      aktualne = false;
    };
  }, []);

  const zestaw = React.useDeferredValue(emoji, null);
  const nazwy = React.useMemo(() => new Map((zestaw ?? []).flatMap((g) => g.emoji.map((e) => [e.id, e.label]))), [zestaw]);
  const grupy = React.useMemo(() => {
    const szukane = bezZnakow(szukana);
    return (zestaw ?? []).map((g) => ({ nazwa: g.nazwa, paczki: naPaczki(g.emoji.filter((e) => e.szukane.includes(szukane))) })).filter((g) => g.paczki.length);
  }, [szukana, zestaw]);

  return (
    <>
      <div className="flex px-3 pt-2.5 pb-2">
        <Szukaj etykieta="Szukaj emoji" podpowiedz="Szukaj, np. rower" fraza={fraza} onZmiana={setFraza} />
      </div>
      {grupy.length > 0 ? (
        <div
          key={szukana}
          className={PRZEWIJANE}
          onClick={(e) => {
            const znak = kliknietyKafel(e);
            if (znak) onPick(znak);
          }}
        >
          {!szukana.trim() && ostatnie.length > 0 && <Ostatnie rodzaj="emoji" ids={ostatnie} nazwa={(id) => nazwy.get(id) ?? id} wybrana={wybrane} />}
          {grupy.map((g) => (
            <section key={g.nazwa} aria-label={g.nazwa}>
              <div aria-hidden="true" className={NAGLOWEK}>
                {g.nazwa}
              </div>
              {g.paczki.map((kafle) => (
                <Paczka key={kafle[0].id} kafle={kafle} wybrany={kafle.some((k) => k.id === wybrane) ? wybrane : null} />
              ))}
            </section>
          ))}
        </div>
      ) : blad ? (
        <p role="alert" className={BRAK}>Nie udało się wczytać emoji. Sprawdź internet i otwórz okienko jeszcze raz.</p>
      ) : (
        zestaw && <p role="status" className={BRAK}>Brak emoji dla „{szukana}”. Spróbuj innego słowa.</p>
      )}
    </>
  );
}

function TwojeIkony({ wybrana, onPick }: { wybrana: string | null; onPick: (path: string) => void }) {
  const [sciezki, setSciezki] = React.useState<string[]>([]);
  React.useEffect(() => {
    let aktualne = true;
    void listOwnIcons().then((lista) => aktualne && setSciezki(lista));
    return () => {
      aktualne = false;
    };
  }, []);
  if (!sciezki.length) return null;
  return (
    <>
      <span className="text-[13px] font-medium">Twoje ikony</span>
      <div className="flex flex-wrap gap-1">
        {sciezki.map((path, i) => (
          <button key={path} type="button" aria-label={`Twoja ikona ${i + 1}`} aria-pressed={path === wybrana} onClick={() => onPick(path)} className={cn(PRZYCISK, "size-11")}>
            <PageIcon icon={formatIcon({ kind: "own", path })} size={28} />
          </button>
        ))}
      </div>
    </>
  );
}
