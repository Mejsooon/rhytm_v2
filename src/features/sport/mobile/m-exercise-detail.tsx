"use client";

// Szczegóły ćwiczenia na telefonie wg CMExerciseDetail: opis, cztery liczby, wykres z wyborem miary,
// „Następny trening”, rozwijana „Historia” i „Rekordy”. Wszystko liczy ExerciseDetail (to samo co web);
// tu tylko wygląd. „Z masą ciała” i „Zmień nazwę” nie mają miejsca w makiecie: ołówek w nagłówku
// i wiersz na dole.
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
  dzien: string; // „czw 12.11”
  serie: string;
  wynik: string;
  rekord: boolean;
  tabela: string[][]; // wiersze: seria i komórki w kolejności `kolumny`
};

export function MExerciseDetail({
  nazwa,
  podtytul,
  liczby,
  miary,
  miara,
  onMiara,
  punkty,
  format,
  unit,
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
  podtytul: string;
  liczby: { k: string; v: string; sub: string; tone: string }[];
  miary: { value: string; label: string }[];
  miara: string;
  onMiara: (value: string) => void;
  punkty: PunktWykresu[];
  format: (v: number) => string;
  unit: string;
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
  // Dół osi poniżej minimum, żeby było widać postęp (jak w makiecie)
  const dol = Math.max(0, min - (max - min) * 0.35);
  const ostatni = punkty.at(-1);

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
        <p className="m-0 text-xs text-muted-foreground tabular-nums">{podtytul}</p>

        <Card className="grid grid-cols-2 overflow-hidden" role="region" aria-label="Liczby">
          {liczby.map((l, i) => (
            <div key={l.k} className={cn("flex min-w-0 flex-col px-3.5 py-2.5", i % 2 === 0 && "border-r border-border", i > 1 && "border-t border-border")}>
              <span className="text-xs text-muted-foreground">{l.k}</span>
              <b className="text-lg font-semibold tabular-nums">{l.v}</b>
              <span className={cn("text-xs text-muted-foreground tabular-nums", l.tone)}>{l.sub}</span>
            </div>
          ))}
        </Card>

        <Card className="flex flex-col gap-3 px-4 py-3.5" role="region" aria-label="Wykres">
          <Segment
            ariaLabel="Miara"
            value={miara}
            onChange={(v) => {
              onMiara(v);
              setTip(null);
            }}
            options={miary}
          />
          {!ostatni ? (
            <p className="m-0 text-sm text-muted-foreground">Brak danych w tym okresie.</p>
          ) : (
            <>
              <div className="flex flex-wrap items-baseline gap-2">
                <span data-testid="m-liczba" className="text-[30px] leading-none font-semibold tracking-[-0.02em] tabular-nums">
                  {format(ostatni.value)}
                </span>
                <span className="text-[13px] text-muted-foreground">{unit}</span>
                {zmiana && (
                  <StatusBadge tone={zmiana.dodatnia ? "green" : "orange"} className="ml-auto tabular-nums before:hidden">
                    {zmiana.tekst}
                  </StatusBadge>
                )}
              </div>
              <div className="flex h-[120px] items-end gap-1.5 border-b border-border">
                {punkty.map((p, i) => (
                  <button
                    key={p.id}
                    type="button"
                    aria-label={`${p.date.replace(/\.\d{4}$/, "")}: ${format(p.value)}`}
                    onClick={() => setTip(tip === i ? null : i)}
                    className="flex h-full min-w-0 flex-1 cursor-pointer items-end border-0 bg-transparent p-0 outline-none focus-visible:shadow-focus"
                  >
                    <span
                      className={cn("block w-full rounded-t-[4px] rounded-b-[1px]", i === punkty.length - 1 ? "bg-[#15803d]" : i === tip ? "bg-primary" : "bg-black/[.14]")}
                      style={{ height: `${max === dol ? 100 : Math.max(3, Math.round(((p.value - dol) / (max - dol)) * 100))}%` }}
                    />
                  </button>
                ))}
              </div>
              <div className="flex justify-between gap-2 text-[11px] text-muted-foreground tabular-nums">
                <span>{punkty[0].label}</span>
                <span className="min-w-0 truncate">{tip !== null && punkty[tip] ? `${punkty[tip].date} · ${format(punkty[tip].value)}` : ""}</span>
                <span>{ostatni.label}</span>
              </div>
            </>
          )}
        </Card>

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
