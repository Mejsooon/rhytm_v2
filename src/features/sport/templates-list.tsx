"use client";

// Lista szablonów treningów (WorkoutTemplates.dc.html, widok listy): ścieżka „Sport / Szablony treningów”,
// „Nowy szablon”, zielony komunikat po zapisie / usunięciu, karty szablonów i karta „+ Nowy szablon”.
// Jedno drzewo dla webu i telefonu (CMWorkoutTemplates): poniżej 800 px nagłówek .m-head ze strzałką do Sportu
// i „+”, karty z liczbą ćwiczeń, listą ćwiczeń, dniami i godziną oraz stopką „Edytuj” / „Rozpocznij”.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CircleCheckIcon, EllipsisIcon, PlusIcon, SearchIcon } from "lucide-react";
import { toast } from "sonner";

import { Button, StatusBadge } from "@/components/controls";
import { weekdayOf } from "@/features/calendar/view-range";
import { ModuleHeader } from "@/components/shell/module-header";
import { createGymSession } from "./actions";
import { GymPlanDialog } from "./gym-plan-dialog";
import type { TemplatesData, TemplateWithItems } from "./load-sport";
import { formatLastUsed, plPlural } from "./model";
import { cn } from "@/lib/utils";
import { HeaderSidebarToggle } from "@/components/shell/header-tools";
import { NotificationBell } from "@/features/notifications/inbox";

const BLAD_ZAPISU = "Nie udało się zapisać. Spróbuj ponownie.";
// Dni w meta karty jak chipy edytora (1 = pn … 7 = nd)
const DNI = ["", "Pn", "Wt", "Śr", "Cz", "Pt", "Sb", "Nd"];

export function TemplatesList({
  data,
  flash,
}: {
  data: TemplatesData;
  // Tekst zielonego komunikatu z adresu (?komunikat=…&nazwa=…) albo null
  flash: string | null;
}) {
  const router = useRouter();

  // Komunikat jest jednorazowy: po pokazaniu zastępujemy adres listą bez ?komunikat/&nazwa,
  // więc odświeżenie go nie powtórzy. Treść trzymamy w stanie, bo po zamianie adresu serwer odda flash = null.
  // Kolejny zapis (także tego samego szablonu) zmienia flash z null na tekst i pokazuje go znowu.
  const [komunikat, setKomunikat] = useState(flash);
  const [poprzedniFlash, setPoprzedniFlash] = useState(flash);
  if (flash !== poprzedniFlash) {
    setPoprzedniFlash(flash);
    if (flash) setKomunikat(flash);
  }
  useEffect(() => {
    if (flash) router.replace("/sport/szablony", { scroll: false });
  }, [flash, router]);

  // Web (NWWorkoutTemplates): wyszukiwarka, zakładki i pasek „Plan tygodnia” z dniami przypisanymi w szablonach
  const [szukaj, setSzukaj] = useState("");
  const [zakladka, setZakladka] = useState<"wszystkie" | "plan" | "bez">("wszystkie");
  const fraza = szukaj.trim().toLowerCase();
  const wPlanie = data.templates.filter((t) => t.weekdays.length > 0);
  const bezDnia = data.templates.filter((t) => t.weekdays.length === 0);
  const widoczne = (zakladka === "plan" ? wPlanie : zakladka === "bez" ? bezDnia : data.templates).filter(
    (t) => fraza === "" || t.name.toLowerCase().includes(fraza) || t.items.some((i) => i.exerciseName.toLowerCase().includes(fraza)),
  );
  const dzisDzien = weekdayOf(data.today);
  const kolejnoscDni = data.profile.weekStart === "mon" ? [1, 2, 3, 4, 5, 6, 7] : [7, 1, 2, 3, 4, 5, 6];

  // „Rozpocznij” = wystąpienie szablonu z dziś (akcja idempotentna). W trakcie wszystkie „Rozpocznij” są
  // zablokowane, a kliknięty ma aria-busy; ref chroni przed podwójnym kliknięciem przed ponownym renderem.
  const tworzy = useRef(false);
  const [startuje, setStartuje] = useState<string | null>(null);
  // Telefon: „Zaplanuj” otwiera okno planu z tym szablonem
  const [planuje, setPlanuje] = useState<TemplateWithItems | null>(null);
  // templateId undefined = pusty trening („Pusty” w oknie planowania)
  async function rozpocznij(templateId: string | undefined, startTime: string) {
    if (tworzy.current) return;
    tworzy.current = true;
    setStartuje(templateId ?? "");
    try {
      const wynik = await createGymSession({
        date: data.today,
        start: startTime.slice(0, 5),
        templateId,
      });
      if (wynik.ok && wynik.id) {
        // Zostajemy w stanie „w trakcie” aż do przejścia na ekran treningu
        router.push(`/sport/trening/${wynik.id}`);
        return;
      }
      toast.error(wynik.ok ? BLAD_ZAPISU : wynik.message);
    } catch {
      toast.error(BLAD_ZAPISU);
    }
    tworzy.current = false;
    setStartuje(null);
  }

  return (
    <div className="flex min-w-0 flex-col">
      {/* Telefon: .m-head z CMWorkoutTemplates (wstecz do Sportu, tytuł na środku, „Nowy szablon”) */}
      <ModuleHeader
        title="Szablony treningów"
        phoneTitle="Szablony"
        phoneOnly
        phoneCenterTitle
        phoneBack={{ href: "/sport", label: "Wstecz" }}
        phoneActions={
          <Button variant="ghost" icon asChild>
            <Link href="/sport/szablony/nowy" aria-label="Nowy szablon">
              <PlusIcon aria-hidden="true" className="size-5" />
            </Link>
          </Button>
        }
      />
      {/* .topbar z okruszkami .crumb (CWorkoutTemplates) */}
      <header className="box-content flex min-h-9 flex-wrap items-center justify-between gap-3 border-b border-border px-6 py-2.5 max-[799px]:hidden">
        <nav
          aria-label="Okruszki"
          className="flex items-center gap-1.5 text-sm text-muted-foreground"
        >
          <HeaderSidebarToggle />
          <Link
            href="/sport"
            className="text-muted-foreground no-underline outline-none hover:text-foreground focus-visible:shadow-focus max-[799px]:inline-flex max-[799px]:min-h-11 max-[799px]:items-center"
          >
            Sport
          </Link>
          <span aria-hidden="true">/</span>
          <span className="font-medium text-foreground">
            Szablony treningów
          </span>
        </nav>
        <div className="flex flex-wrap items-center gap-2">
          <NotificationBell />
          <Button asChild variant="primary">
            <Link href="/sport/szablony/nowy">
              <PlusIcon aria-hidden="true" className="size-4" />
              Nowy szablon
            </Link>
          </Button>
        </div>
      </header>

      <div className="box-border flex w-full flex-col gap-6 px-6 py-7 max-[799px]:gap-3.5 max-[799px]:px-4 max-[799px]:pt-4 max-[799px]:pb-6">
        <div>
          <h1 className="m-0 text-2xl font-semibold tracking-[-0.02em] max-[799px]:hidden">
            Szablony treningów
          </h1>
          <p className="m-0 mt-1.5 text-sm text-muted-foreground max-[799px]:hidden">
            Gotowa lista ćwiczeń i serii. „Rozpocznij” tworzy trening, a wyniki z ostatniego razu widać w kolumnie „Poprzednio”.
          </p>
          <p className="m-0 text-[15px] text-muted-foreground min-[800px]:hidden">
            {plPlural(data.templates.length, "szablon siłowni", "szablony siłowni", "szablonów siłowni")}
          </p>
        </div>

        <div className="flex flex-col gap-4 max-[799px]:hidden">
          <label className="flex h-9 max-w-sm items-center gap-2 rounded-lg border border-input bg-white px-3 text-muted-foreground shadow-xs focus-within:border-primary">
            <SearchIcon aria-hidden="true" className="size-4 flex-none" />
            <input
              type="search"
              aria-label="Szukaj szablonu lub ćwiczenia"
              placeholder="Szukaj szablonu lub ćwiczenia"
              value={szukaj}
              onChange={(e) => setSzukaj(e.target.value)}
              className="min-w-0 flex-1 border-0 bg-transparent text-sm text-foreground outline-none placeholder:text-faint-foreground"
            />
          </label>
          <section aria-label="Plan tygodnia" className="rounded-xl border border-border bg-white shadow-card">
            <div className="flex items-baseline justify-between px-6 pt-4 pb-3">
              <h2 className="m-0 text-base font-semibold">Plan tygodnia</h2>
              <span className="text-xs text-muted-foreground">Dni przypisane w szablonach</span>
            </div>
            <div className="grid grid-cols-7 border-t border-border">
              {kolejnoscDni.map((d) => {
                const szablony = data.templates.filter((t) => t.weekdays.includes(d));
                return (
                  <div key={d} className="flex min-h-[72px] flex-col gap-1.5 border-l border-border px-4 py-3 first:border-l-0">
                    <span className={cn("text-xs text-muted-foreground", d === dzisDzien && "font-semibold text-foreground")}>
                      {d === dzisDzien ? `${DNI[d]} · dziś` : DNI[d]}
                    </span>
                    {szablony.length === 0 ? (
                      <span className="text-xs text-faint-foreground">wolne</span>
                    ) : (
                      szablony.map((t) => (
                        <span key={t.id} className="w-fit rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium">
                          {t.name}
                        </span>
                      ))
                    )}
                  </div>
                );
              })}
            </div>
          </section>
          <div role="tablist" aria-label="Filtr szablonów" className="flex gap-5 border-b border-border">
            {(
              [
                ["wszystkie", "Wszystkie", data.templates.length],
                ["plan", "W planie tygodnia", wPlanie.length],
                ["bez", "Bez dnia", bezDnia.length],
              ] as const
            ).map(([klucz, nazwa, ile]) => (
              <button
                key={klucz}
                type="button"
                role="tab"
                aria-selected={zakladka === klucz}
                onClick={() => setZakladka(klucz)}
                className={cn(
                  "-mb-px cursor-pointer border-0 border-b-2 border-transparent bg-transparent px-0.5 pb-2.5 text-sm text-muted-foreground outline-none focus-visible:shadow-focus",
                  zakladka === klucz && "border-brand font-semibold text-foreground",
                )}
              >
                {nazwa} <span className="text-xs">{ile}</span>
              </button>
            ))}
          </div>
        </div>

        {komunikat && (
          // .alert.ok: zielona ramka, ikona i delikatne tło
          <div
            role="status"
            className="flex items-center gap-2.5 rounded-lg border border-success-border bg-success/[.04] px-3.5 py-3 text-sm text-foreground"
          >
            <CircleCheckIcon
              aria-hidden="true"
              className="size-4 flex-none text-success"
            />
            <span>{komunikat}</span>
          </div>
        )}

        <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-4 max-[799px]:grid-cols-1 max-[799px]:gap-3.5">
          {widoczne.map((t) => {
            const naglowekId = `szablon-${t.id}`;
            const serie = t.items.reduce((a, i) => a + i.sets_count, 0);
            const dni = [...t.weekdays].sort((a, b) => a - b);
            const meta = `${plPlural(t.items.length, "ćwiczenie", "ćwiczenia", "ćwiczeń")} · ${plPlural(serie, "seria", "serie", "serii")}${dni.length ? ` · ${dni.map((d) => DNI[d]).join(", ")}` : ""}`;
            // Telefon (MNWorkoutTemplates): „Klatka, barki, triceps · 6 ćwiczeń”
            const miesnie = [
              ...new Set(
                t.items.flatMap((i) => {
                  const g = data.exercises.find((e) => e.id === i.exercise_id)?.muscle_group;
                  return g ? [g.charAt(0).toUpperCase() + g.slice(1)] : [];
                }),
              ),
            ];
            const opis = [miesnie.join(", "), plPlural(t.items.length, "ćwiczenie", "ćwiczenia", "ćwiczeń")].filter(Boolean).join(" · ");
            return (
              <section
                key={t.id}
                aria-labelledby={naglowekId}
                // .card z coss.css (jak Card, ale jako region)
                className="relative flex flex-col rounded-xl border border-border bg-white bg-clip-padding shadow-card"
              >
                <div className="flex items-center justify-between gap-3 px-6 pt-5">
                  <span
                    id={naglowekId}
                    className="min-w-0 truncate text-base leading-[1.3] font-semibold max-[799px]:flex-1 max-[799px]:text-[17px]"
                  >
                    {t.name}
                  </span>
                  <StatusBadge
                    tone="gray"
                    className="shrink-0 tabular-nums max-[799px]:hidden"
                  >
                    {`ostatnio: ${formatLastUsed(t.last_used_at, data.profile.timezone)}`}
                  </StatusBadge>
                  <Button variant="ghost" icon asChild className="-mr-2 flex-none min-[800px]:hidden">
                    <Link href={`/sport/szablony/${t.id}`} aria-label={`Edytuj: ${t.name}`}>
                      <EllipsisIcon aria-hidden="true" className="size-5" />
                    </Link>
                  </Button>
                </div>
                <div className="flex flex-1 flex-col gap-2 px-6 pt-2 max-[799px]:gap-2.5 max-[799px]:px-4">
                  <span className="text-xs text-muted-foreground tabular-nums max-[799px]:hidden">
                    {meta}
                  </span>
                  <span data-testid="tel-opis" className="text-[15px] text-muted-foreground min-[800px]:hidden">
                    {opis}
                  </span>
                  <span className="flex flex-wrap gap-1.5 min-[800px]:hidden">
                    <StatusBadge tone="outline" className="tabular-nums">
                      {plPlural(serie, "seria", "serie", "serii")}
                    </StatusBadge>
                    <StatusBadge tone="outline" className="tabular-nums">
                      {t.last_used_at ? `ostatnio ${formatLastUsed(t.last_used_at, data.profile.timezone)}` : "nieużywany"}
                    </StatusBadge>
                  </span>
                  <div className="flex flex-wrap gap-1 max-[799px]:hidden">
                    {t.items.length ? (
                      t.items.map((i, idx) => (
                        <StatusBadge
                          key={`${i.exerciseName}-${idx}`}
                          tone="outline"
                          className="max-w-full"
                        >
                          <span className="min-w-0 truncate">
                            {i.exerciseName}
                          </span>
                        </StatusBadge>
                      ))
                    ) : (
                      <StatusBadge tone="outline">Brak ćwiczeń</StatusBadge>
                    )}
                  </div>
                </div>
                {/* Telefon (MNWorkoutTemplates): „Rozpocznij” i „Zaplanuj” po połowie; „Edytuj” pod „⋯” */}
                <div className="flex gap-2 px-6 pt-4 pb-5 max-[799px]:px-4 max-[799px]:pt-3 max-[799px]:pb-4">
                  <Button
                    variant="primary"
                    size="sm"
                    className="max-[799px]:h-11 max-[799px]:flex-1 max-[799px]:justify-center"
                    disabled={startuje !== null}
                    aria-busy={startuje === t.id ? true : undefined}
                    onClick={() => void rozpocznij(t.id, t.start_time)}
                  >
                    Rozpocznij
                  </Button>
                  <Button size="sm" className="h-11 flex-1 justify-center min-[800px]:hidden" onClick={() => setPlanuje(t)}>
                    Zaplanuj
                  </Button>
                  <Button asChild size="sm" className="max-[799px]:hidden">
                    <Link href={`/sport/szablony/${t.id}`}>Edytuj</Link>
                  </Button>
                </div>
              </section>
            );
          })}
          {/* .card z przerywaną ramką: ikona w ramce .empty-ic i podpis */}
          <Link
            href="/sport/szablony/nowy"
            aria-label="+ Nowy szablon"
            className="flex min-h-[190px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed max-[799px]:hidden border-border bg-transparent text-sm text-muted-foreground no-underline outline-none hover:text-foreground focus-visible:shadow-focus"
          >
            <span className="grid size-10 place-items-center rounded-md border border-border bg-white text-muted-foreground shadow-xs">
              <PlusIcon aria-hidden="true" className="size-4" />
            </span>
            Nowy szablon
          </Link>
        </div>
      </div>
      {planuje && (
        <GymPlanDialog
          templates={data.templates}
          today={data.today}
          clock={data.profile.clock}
          weekStart={data.profile.weekStart}
          date={data.today}
          start={planuje.start_time.slice(0, 5)}
          templateId={planuje.id}
          onClose={() => setPlanuje(null)}
          onStartNow={(input) => void rozpocznij(input.templateId, input.start)}
          onDelete={() => setPlanuje(null)}
        />
      )}
    </div>
  );
}
