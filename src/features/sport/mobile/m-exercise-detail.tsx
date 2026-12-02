"use client";

// Szczegóły ćwiczenia na telefonie wg MNExerciseDetail: czipy (mięsień, sprzęt, szablon), karta z główną
// miarą (1RM), zmianą i wykresem liniowym, zakres 1 mies. / 3 mies. / Rok, cztery kafle i „Historia”.
// Wszystko liczy ExerciseDetail (to samo co web); tu tylko wygląd. Poza makietą zostają „Następny trening”,
// „Rekordy”, „Z masą ciała” i ołówek „Zmień nazwę”, żeby telefon nie tracił funkcji.
import { useState } from "react";
import Link from "next/link";
import { PencilIcon } from "lucide-react";

import { Button, Card, Segment, StatusBadge, Switch } from "@/components/controls";
import { ModuleHeader } from "@/components/shell/module-header";
import { cn } from "@/lib/utils";
import type { ExerciseRecord } from "../exercise-stats";

export type PunktWykresu = { id: string; label: string; date: string; value: number; detail: string };

export type WierszHistorii = {
  id: string;
  dzien: string; // „czw 12.11 · Push”
  serie: string;
  wynik: string;
  rekord: boolean;
  tabela: string[][]; // wiersze: seria i komórki w kolejności `kolumny`
};

export type ZakresTelefonu = "1m" | "3m" | "rok";

const MIESIACE = ["sty", "lut", "mar", "kwi", "maj", "cze", "lip", "sie", "wrz", "paź", "lis", "gru"];

export function MExerciseDetail({
  nazwa,
  czipy,
  etykieta,
  kafle,
  zakres,
  onZakres,
  punkty,
  format,
  zmiana,
  nastepny,
  kolumny,
  historia,
  rekordy,
  zCiezarem,
  zMasaCiala,
  onToggleBodyweight,
  onRename,
}: {
  nazwa: string;
  czipy: string[];
  etykieta: string;
  kafle: { k: string; v: string; small: string }[];
  zakres: ZakresTelefonu;
  onZakres: (z: ZakresTelefonu) => void;
  punkty: PunktWykresu[];
  format: (v: number) => string;
  zmiana: { tekst: string; dodatnia: boolean } | null;
  nastepny: {
    opis: string;
    cel: { goal: string; last: string; change: string } | null;
    href: string | null; // istniejąca sesja
    onStart: () => void;
    startuje: boolean;
  } | null;
  kolumny: string[];
  historia: WierszHistorii[];
  rekordy: (ExerciseRecord & { data: string })[];
  zCiezarem: boolean;
  zMasaCiala: boolean;
  onToggleBodyweight: (v: boolean) => void;
  onRename: () => void;
}) {
  const [tip, setTip] = useState<number | null>(null);
  const [otwarta, setOtwarta] = useState<string | null>(null);
  const [wszystkie, setWszystkie] = useState(false);

  const wartosci = punkty.map((p) => p.value);
  const max = Math.max(0, ...wartosci);
  const min = Math.min(max, ...wartosci);
  const ostatni = punkty.at(-1);
  // Linia w polu 326×120 jak w makiecie: x równo co punkt, y od 15 (max) do 100 (min)
  const x = (i: number) => (punkty.length < 2 ? 163 : (i / (punkty.length - 1)) * 326);
  const y = (v: number) => (max === min ? 57 : 100 - ((v - min) / (max - min)) * 85);
  // Etykiety miesięcy pod wykresem: kolejne miesiące punktów („dd.mm”)
  const miesiace = [...new Set(punkty.map((p) => MIESIACE[Number(p.label.slice(3, 5)) - 1]))];

  return (
    <div data-testid="m-cwiczenie" className="flex min-w-0 flex-col min-[800px]:hidden">
      <ModuleHeader
        title={nazwa}
        phoneOnly
        phoneCenterTitle
        phoneBack={{ href: "/sport", label: "Wstecz" }}
        phoneActions={
          <Button variant="ghost" icon aria-label="Zmień nazwę ćwiczenia" onClick={onRename}>
            <PencilIcon size={18} aria-hidden="true" />
          </Button>
        }
      />
      <div className="flex flex-col gap-4 px-4 pt-3 pb-6">
        {czipy.length > 0 && (
          <ul aria-label="Cechy" className="m-0 flex list-none flex-wrap gap-2 p-0">
            {czipy.map((c, i) => (
              <li
                key={c}
                className={cn("rounded-full border px-3 py-1 text-[13px]", i === 0 ? "border-foreground bg-foreground text-background" : "border-border text-foreground")}
              >
                {c}
              </li>
            ))}
          </ul>
        )}

        <Card className="flex flex-col gap-2.5 px-4 py-3.5" role="region" aria-label="Wykres">
          <div className="flex items-start justify-between gap-2">
            <span className="min-w-0">
              <span className="block text-xs text-muted-foreground">{etykieta}</span>
              {ostatni && (
                <b data-testid="m-liczba" className="block text-[30px] leading-tight font-semibold tracking-[-0.02em] tabular-nums">
                  {format(ostatni.value)}
                </b>
              )}
            </span>
            {zmiana && (
              <span data-testid="m-zmiana" className="flex-none">
                <StatusBadge tone={zmiana.dodatnia ? "green" : "orange"} className="tabular-nums before:hidden">
                  {zmiana.tekst}
                </StatusBadge>
              </span>
            )}
          </div>
          {!ostatni ? (
            <p className="m-0 text-sm text-muted-foreground">Brak danych w tym okresie.</p>
          ) : (
            <>
              <div className="relative h-[120px]">
                <svg width="100%" height="120" viewBox="0 0 326 120" preserveAspectRatio="none" aria-hidden="true" className="block overflow-visible">
                  <polyline
                    points={punkty.map((p, i) => `${x(i)},${y(p.value)}`).join(" ")}
                    fill="none"
                    stroke="#3f7350"
                    strokeWidth="2.5"
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>
                {/* Punkty jako przyciski (dymek z treningiem), poza SVG, żeby nie rozciągało kółek */}
                {punkty.map((p, i) => (
                  <button
                    key={p.id}
                    type="button"
                    aria-label={`${p.date.replace(/\.\d{4}$/, "")}: ${format(p.value)}`}
                    onClick={() => setTip(tip === i ? null : i)}
                    className="absolute grid size-6 -translate-x-1/2 -translate-y-1/2 cursor-pointer place-items-center rounded-full border-0 bg-transparent p-0 outline-none focus-visible:shadow-focus"
                    style={{ left: `${(x(i) / 326) * 100}%`, top: `${(y(p.value) / 120) * 100}%` }}
                  >
                    <span className={cn("block rounded-full", i === punkty.length - 1 ? "size-2 bg-foreground" : i === tip ? "size-2 bg-primary" : "size-[5px] bg-[#3f7350]")} />
                  </button>
                ))}
              </div>
              <div className="flex justify-between gap-2 text-[11px] text-muted-foreground tabular-nums">
                {tip !== null && punkty[tip] ? (
                  <span className="min-w-0 truncate">{`${punkty[tip].date} · ${format(punkty[tip].value)}`}</span>
                ) : (
                  miesiace.map((m) => <span key={m}>{m}</span>)
                )}
              </div>
            </>
          )}
          <Segment
            ariaLabel="Zakres"
            value={zakres}
            onChange={(v) => {
              onZakres(v);
              setTip(null);
            }}
            options={[
              { value: "1m", label: "1 mies." },
              { value: "3m", label: "3 mies." },
              { value: "rok", label: "Rok" },
            ]}
          />
        </Card>

        <div className="grid grid-cols-2 gap-2.5" role="region" aria-label="Liczby">
          {kafle.map((k) => (
            <div key={k.k} className="flex min-w-0 flex-col gap-0.5 rounded-[14px] border border-border px-3.5 py-3">
              <span className="text-xs text-muted-foreground">{k.k}</span>
              <b className="text-[22px] font-bold tracking-[-0.02em] tabular-nums">
                {k.v}
                {k.small && <small className="ml-[3px] text-[13px] font-medium tracking-normal text-muted-foreground">{k.small}</small>}
              </b>
            </div>
          ))}
        </div>

        {nastepny && (
          <Card className="flex flex-col gap-3 px-4 py-3.5" role="region" aria-label="Następny trening">
            <div className="flex items-center justify-between">
              <b className="font-semibold">Następny trening</b>
              <StatusBadge tone="gray">zaplanowany</StatusBadge>
            </div>
            <div className="text-xs text-muted-foreground tabular-nums">{nastepny.opis}</div>
            {nastepny.cel && (
              <div className="flex items-center justify-between gap-3 rounded-md border border-border px-3 py-2.5">
                <span>
                  <span className="block text-xs text-muted-foreground">Cel na ostatnią serię</span>
                  <b className="font-semibold tabular-nums">{nastepny.cel.goal}</b>
                </span>
                <span className="text-right text-xs text-muted-foreground tabular-nums">
                  {`ostatnio ${nastepny.cel.last}`}
                  <br />
                  {nastepny.cel.change}
                </span>
              </div>
            )}
            {nastepny.href ? (
              <Button asChild variant="primary" className="h-11 justify-center">
                <Link href={nastepny.href}>Rozpocznij trening</Link>
              </Button>
            ) : (
              <Button variant="primary" className="h-11 justify-center" disabled={nastepny.startuje} onClick={nastepny.onStart}>
                Rozpocznij trening
              </Button>
            )}
          </Card>
        )}

        <Card className="overflow-hidden" role="region" aria-label="Historia">
          <div className="flex items-baseline justify-between px-4 pt-3.5 pb-2.5">
            <b className="font-semibold">Historia</b>
            <span className="text-xs text-muted-foreground tabular-nums">{`${historia.length} tr.`}</span>
          </div>
          {historia.length === 0 && <p className="m-0 border-t border-border px-4 py-3 text-sm text-muted-foreground">Brak zrobionych serii tego ćwiczenia.</p>}
          {(wszystkie ? historia : historia.slice(0, 4)).map((h) => (
            <div key={h.id}>
              <button
                type="button"
                aria-expanded={otwarta === h.id}
                onClick={() => setOtwarta(otwarta === h.id ? null : h.id)}
                className="flex min-h-14 w-full cursor-pointer items-center gap-3 border-0 border-t border-solid border-border bg-transparent px-4 py-2 text-left text-sm text-foreground outline-none focus-visible:shadow-focus-inset"
              >
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <b className="font-medium tabular-nums">{h.dzien}</b>
                    {h.rekord && <StatusBadge tone="green">rekord</StatusBadge>}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground tabular-nums">{h.serie}</span>
                </span>
                <span className="flex-none tabular-nums">{h.wynik}</span>
              </button>
              {otwarta === h.id && (
                <div className="flex flex-col gap-2 bg-black/[.025] px-4 pt-1 pb-3">
                  <table className="w-full border-collapse overflow-hidden rounded-md border border-border bg-white text-[13px]">
                    <thead>
                      <tr>
                        {kolumny.map((k) => (
                          <th key={k} scope="col" className="border-b border-border px-2.5 py-1.5 text-left text-xs font-medium text-muted-foreground">
                            {k}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {h.tabela.map((w, j) => (
                        <tr key={j}>
                          {w.map((k, i) => (
                            <td key={i} className="border-t border-black/5 px-2.5 py-1.5 tabular-nums">
                              {k}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <Button asChild className="h-11 justify-center">
                    <Link href={`/sport/trening/${h.id}`}>Otwórz trening</Link>
                  </Button>
                </div>
              )}
            </div>
          ))}
          {historia.length > 4 && (
            <Button
              variant="ghost"
              className="h-11 w-full justify-center rounded-none border-0 border-t border-solid border-border"
              onClick={() => {
                setWszystkie(!wszystkie);
                setOtwarta(null);
              }}
            >
              {wszystkie ? "Pokaż mniej" : `Pokaż wszystkie (${historia.length})`}
            </Button>
          )}
        </Card>

        <Card className="px-4 py-3.5" role="region" aria-label="Rekordy">
          <b className="font-semibold">Rekordy</b>
          {rekordy.length === 0 && <p className="m-0 pt-2 text-sm text-muted-foreground">Jeszcze brak.</p>}
          {rekordy.map((r) => (
            <div key={r.label} className="flex items-center gap-3 border-t border-black/[.06] py-2.5 first-of-type:mt-2">
              <span className="min-w-0 flex-1">{r.label}</span>
              {r.fresh && <StatusBadge tone="green">nowy</StatusBadge>}
              <span className="text-right">
                <b className="block font-semibold tabular-nums">{r.value}</b>
                <span className="text-xs text-muted-foreground tabular-nums">{r.data}</span>
              </span>
            </div>
          ))}
        </Card>

        {zCiezarem && (
          <Card>
            <div className="m-row">
              <span className="flex-1">Z masą ciała</span>
              <Switch checked={zMasaCiala} onChange={onToggleBodyweight} ariaLabel="Z masą ciała" />
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
