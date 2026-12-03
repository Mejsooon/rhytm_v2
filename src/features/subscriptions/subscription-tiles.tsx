"use client";

// Widok „Karty” Subskrypcji (NWMain): pasek (przełącznik Karty/Tabela z rodzica, Filtruj, Eksportuj CSV, szukajka),
// linia liczb z przełącznikiem „Odnowienia w kalendarzu”, zakładki i kafelki w grupach z „Wstrzymaj” / „Wznów”.
import * as React from "react";
import { Download, ListFilter, Search } from "lucide-react";
import { toast } from "sonner";

import { ActionPopover, Button, Checkbox, StatusBadge, Switch, type BadgeTone } from "@/components/controls";
import { formatMoney } from "@/features/pages/fields";
import type { WebTableApi } from "@/features/pages/table/page-table";
import { PLAKIETKA } from "@/features/pages/table/table-toolbar";
import { subscriptionTiles, subsStats, tileGroups, type SubsTab, type SubTile } from "./tiles-model";

const ZAKLADKI: [SubsTab, string][] = [
  ["all", "Wszystkie"],
  ["on", "Aktywne"],
  ["soon", "Odnowienia w 7 dni"],
  ["off", "Wstrzymane"],
];
const ZAKLADKA =
  "inline-flex h-9 cursor-pointer items-center gap-1.5 border-0 border-b-2 border-transparent bg-transparent px-0.5 font-[inherit] text-sm font-medium whitespace-nowrap text-muted-foreground outline-none focus-visible:shadow-focus aria-selected:border-b-foreground aria-selected:text-foreground";

const zl = (n: number) => `${formatMoney(n)} zł`;
const ddmm = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}`;
const kiedy = (dni: number) => (dni === 0 ? "dziś" : dni === 1 ? "jutro" : `za ${dni} dni`);
const cykl = (t: SubTile) => (t.amount?.cycle === "year" ? "rok" : "mies.");

function status(t: SubTile): [string, BadgeTone] {
  if (!t.active) return ["Wstrzymana", "gray"];
  if (t.soon) return [`Odnowienie ${kiedy(t.days as number)}`, "orange"];
  return ["Aktywna", "green"];
}

export function SubscriptionTiles({ api, today, leading }: { api: WebTableApi; today: string; leading: React.ReactNode }) {
  const [zakladka, setZakladka] = React.useState<SubsTab>("all");
  const [szukaj, setSzukaj] = React.useState("");
  const [kategorie, setKategorie] = React.useState<string[]>([]);
  const [filtrOtwarty, setFiltrOtwarty] = React.useState(false);

  const wszystkie = subscriptionTiles(api.fields, api.allRows, today);
  const staty = subsStats(wszystkie);
  const q = szukaj.trim().toLowerCase();
  const pasujace = wszystkie.filter(
    (t) => (!q || t.name.toLowerCase().includes(q)) && (kategorie.length === 0 || (t.category !== null && kategorie.includes(t.category))),
  );
  const grupy = tileGroups(pasujace, zakladka);
  const opcjeKategorii = api.fields.find((f) => f.type === "select")?.config.options ?? [];
  const odnowienie = api.fields.find((f) => f.type === "renewal");
  const aktywnaPole = odnowienie ? api.fields.find((f) => f.id === odnowienie.config.active_field_id) : undefined;

  const przelacz = async (t: SubTile, wlacz: boolean) => {
    if (!aktywnaPole) return;
    const ok = await api.updateCell(t.row, aktywnaPole, wlacz);
    if (!ok) return;
    toast(`${wlacz ? "Wznowiono" : "Wstrzymano"} „${t.name}”`, {
      action: { label: "Cofnij", onClick: () => void api.updateCell(t.row, aktywnaPole, !wlacz) },
    });
  };

  const liczby: [string, string][] = [
    ["Miesięcznie", zl(staty.monthly)],
    ["Rocznie", zl(staty.yearly)],
    ["Najbliższe odnowienie", staty.next ? `${staty.next.name} · ${kiedy(staty.next.days as number)}` : "—"],
    ["Aktywne", String(staty.active)],
  ];

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {leading}
        <ActionPopover
          open={filtrOtwarty}
          onOpenChange={setFiltrOtwarty}
          ariaLabel="Filtr kategorii"
          width={240}
          trigger={
            <Button aria-haspopup="dialog">
              <ListFilter aria-hidden="true" className="size-4" />
              Filtruj
              {kategorie.length > 0 && <span className={PLAKIETKA}>{kategorie.length}</span>}
            </Button>
          }
        >
          <div className="flex flex-col gap-1 p-1">
            <span className="px-1.5 pt-1 text-xs text-muted-foreground">Kategoria</span>
            {opcjeKategorii.map((o) => (
              <div key={o.id} className="flex items-center justify-between gap-2 px-1.5 py-1">
                <Checkbox
                  checked={kategorie.includes(o.label)}
                  onChange={(v) => setKategorie((k) => (v ? [...k, o.label] : k.filter((x) => x !== o.label)))}
                  label={o.label}
                />
                <span className="text-xs text-muted-foreground tabular-nums">
                  {wszystkie.filter((t) => t.category === o.label).length}
                </span>
              </div>
            ))}
            <div className="mt-1 flex justify-between border-t border-black/[.06] px-1 pt-2">
              <Button variant="ghost" size="sm" onClick={() => setKategorie([])}>
                Wyczyść
              </Button>
              <Button size="sm" onClick={() => setFiltrOtwarty(false)}>
                Gotowe
              </Button>
            </div>
          </div>
        </ActionPopover>
        <Button onClick={api.exportCsv}>
          <Download aria-hidden="true" className="size-4" />
          Eksportuj CSV
        </Button>
        <label className="relative inline-flex items-center">
          <Search aria-hidden="true" className="absolute left-2.5 size-4 text-[#a3a3a3]" />
          <input
            type="search"
            aria-label="Szukaj subskrypcji"
            placeholder="Szukaj subskrypcji"
            value={szukaj}
            onChange={(e) => setSzukaj(e.target.value)}
            className="h-8 w-[260px] min-w-0 rounded-md border border-field-border bg-white bg-clip-padding pr-2 pl-8 text-sm text-foreground shadow-xs outline-none placeholder:text-faint-foreground focus:border-ring focus:shadow-halo"
          />
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div aria-label="Podsumowanie" role="group" className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted-foreground">
          {liczby.map(([k, v]) => (
            <span key={k}>
              {k} <b className="font-semibold text-foreground tabular-nums">{v}</b>
            </span>
          ))}
        </div>
        {odnowienie && (
          <span className="inline-flex items-center gap-2 text-sm">
            <Switch
              checked={odnowienie.config.show_in_calendar !== false}
              disabled={api.readOnly}
              ariaLabel="Odnowienia w kalendarzu"
              onChange={(v) => void api.patchField(odnowienie, { config: { ...odnowienie.config, show_in_calendar: v } })}
            />
            Odnowienia w kalendarzu
          </span>
        )}
      </div>

      <div role="tablist" aria-label="Filtr subskrypcji" className="flex flex-wrap gap-[18px] border-b border-black/[.08]">
        {ZAKLADKI.map(([id, nazwa]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={zakladka === id}
            onClick={() => setZakladka(id)}
            className={ZAKLADKA}
          >
            {nazwa}{" "}
            <span className="text-xs text-[#a3a3a3] tabular-nums">
              {tileGroups(wszystkie, id).reduce((n, g) => n + g.tiles.length, 0)}
            </span>
          </button>
        ))}
      </div>

      {grupy.length === 0 && (
        <p className="m-0 rounded-lg border border-border bg-white px-4 py-5 text-sm text-muted-foreground">
          {q ? `Brak subskrypcji dla „${szukaj.trim()}”.` : "Brak subskrypcji w tej zakładce."}
        </p>
      )}
      {grupy.map((g) => (
        <section key={g.title} aria-label={g.title} className="flex flex-col gap-3">
          <h2 className="m-0 flex items-center gap-2 text-base font-semibold">
            {g.title} <span className={PLAKIETKA}>{g.tiles.length}</span>
          </h2>
          <div className="grid grid-cols-4 gap-3 max-[1300px]:grid-cols-3 max-[1050px]:grid-cols-2">
            {g.tiles.map((t) => {
              const [st, ton] = status(t);
              return (
                <article key={t.row.id} aria-label={t.name} className="flex flex-col rounded-lg border border-border bg-white">
                  <div className="flex flex-1 flex-col gap-2 p-4">
                    <div className="flex items-start gap-2.5">
                      <span aria-hidden="true" className="grid size-8 flex-none place-items-center rounded-md bg-subtle text-[13px] font-semibold">
                        {t.ini}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <b className="truncate text-sm font-medium">{t.name}</b>
                        <span className="text-xs text-muted-foreground">{t.category ?? "Bez kategorii"}</span>
                      </span>
                      <StatusBadge tone={ton}>{st}</StatusBadge>
                    </div>
                    <div className="text-xl font-semibold tracking-[-0.01em] tabular-nums">
                      {t.amount ? zl(t.amount.amount) : "—"}
                      <small className="ml-1 text-xs font-normal text-muted-foreground">/ {cykl(t)}</small>
                    </div>
                    <span className="text-[13px] text-muted-foreground tabular-nums">
                      {!t.active
                        ? "Wstrzymana — nie liczy się do sum"
                        : t.next
                          ? `Następne odnowienie ${ddmm(t.next)}${t.amount?.cycle === "year" ? ` · ≈ ${zl(t.amount.amount / 12)} / mies.` : ""}`
                          : "Bez daty odnowienia"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 border-t border-black/[.06] px-4 py-2.5">
                    <span className="text-[13px] text-muted-foreground tabular-nums">
                      {t.active ? "Pokazuj w kalendarzu" : t.next ? `Od ${ddmm(t.next)} bez płatności` : "Bez płatności"}
                    </span>
                    {t.canToggle && !api.readOnly && (
                      <Button
                        size="sm"
                        variant={t.active ? "secondary" : "primary"}
                        aria-label={`${t.active ? "Wstrzymaj" : "Wznów"} ${t.name}`}
                        onClick={() => void przelacz(t, !t.active)}
                      >
                        {t.active ? "Wstrzymaj" : "Wznów"}
                      </Button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
