"use client";

import Link from "next/link";
import { ChevronRight, CircleHelp, History, Plus, Settings, Star, Trash } from "lucide-react";

import { ModuleHeader } from "@/components/shell/module-header";
import type { SidebarData } from "@/components/shell/load-sidebar";
import type { PageSummary } from "@/features/pages/load-pages";
import { rowsForm, rowsLabel } from "@/features/pages/rows-label";
import { useVault } from "@/features/vault/vault-provider";
import { cn } from "@/lib/utils";

// Ekran „Więcej” (MNMore.dc.html): karta konta, „Moduły” (Hasła + włączone moduły) z „Dodaj”, „Aplikacja”
// (Subskrypcje, Kosz, Ustawienia, Pomoc) i karta planu. Od 800 px ta sama treść w wąskiej kolumnie.
// Klasy z bazy MN: .mn-c (karta), .mn-grp/.mn-r (grupa wierszy), .mn-gl (etykieta grupy), .mn-av.s (kafelek 30 px).
const GRUPA = "m-0 list-none overflow-hidden rounded-2xl border border-black/8 bg-white p-0";
const WIERSZ =
  "flex min-h-14 items-center gap-3 px-3.5 py-2.5 text-inherit no-underline outline-none hover:bg-[#fafafa] focus-visible:shadow-focus";
const KAFELEK = "grid size-[30px] flex-none place-items-center rounded-[9px] text-xs font-bold";
const ETYKIETA = "text-[13px] font-semibold tracking-[.04em] text-[#6b6b73] uppercase";
// Kolory kafelków modułów z makiety (Projekty, Książki, Strony WWW)
const KOLOR: Record<string, string> = {
  projects: "bg-[#15803d] text-white",
  books: "bg-[#a16207] text-white",
  websites: "bg-[#0369a1] text-white",
};

function Strzalka() {
  return <ChevronRight size={18} aria-hidden="true" className="flex-none text-[#a1a1aa]" />;
}

export function MMore({
  user,
  plan,
  pages,
  counts,
}: {
  user: { displayName: string; email: string };
  plan: "free" | "pro" | undefined;
  pages: PageSummary[];
  counts: SidebarData["counts"];
}) {
  const sejf = useVault();
  const stanSejfu =
    sejf.status === "odblokowany"
      ? "Sejf odblokowany"
      : sejf.status === "zablokowany"
        ? "Sejf zablokowany"
        : sejf.status === "brak"
          ? "Sejf nieustawiony"
          : sejf.status === "nieobslugiwany"
            ? "Sejf niedostępny"
            : "Sejf";
  const hasla = counts.hasla;
  const formaHasel = hasla === undefined ? null : rowsForm(hasla);
  const opisHasel =
    hasla === undefined
      ? stanSejfu
      : `${stanSejfu} · ${hasla} ${formaHasel === "one" ? "hasło" : formaHasel === "few" ? "hasła" : "haseł"}`;
  const subskrypcje = counts.subskrypcje;
  const formaSub = subskrypcje === undefined ? null : rowsForm(subskrypcje);
  const opisSub =
    subskrypcje === undefined
      ? "odnowienia i koszty"
      : `${subskrypcje} ${formaSub === "one" ? "aktywna" : formaSub === "few" ? "aktywne" : "aktywnych"}`;

  const aplikacja = [
    { href: "/subskrypcje", nazwa: "Subskrypcje", opis: opisSub, ikona: <History size={16} className="-scale-x-100" />, kolor: "bg-[#fff7ed] text-[#c2410c]" },
    { href: "/ustawienia/kosz", nazwa: "Kosz", opis: null, ikona: <Trash size={16} />, kolor: "bg-[#f4f4f5] text-[#3f3f46]" },
    { href: "/ustawienia", nazwa: "Ustawienia", opis: null, ikona: <Settings size={16} />, kolor: "bg-[#f4f4f5] text-[#3f3f46]" },
    { href: "/ustawienia/pomoc", nazwa: "Pomoc i opinie", opis: null, ikona: <CircleHelp size={16} />, kolor: "bg-[#f4f4f5] text-[#3f3f46]" },
  ];

  return (
    <div className="flex flex-1 flex-col bg-[#fafafa]">
      <ModuleHeader title="Więcej" webOnly />
      <div data-kolumna className="mx-auto flex w-full max-w-[480px] flex-col gap-4 px-4 pb-6">
        {/* .mn-lt: duży tytuł telefonu (na webie tytuł jest w okruszkach) */}
        <h1 className="m-0 px-0 pt-1 pb-0 text-[30px] leading-9 font-bold tracking-[-.025em] min-[800px]:hidden">Więcej</h1>

        <Link
          href="/ustawienia/konto"
          className="flex items-center gap-3 rounded-2xl border border-black/8 bg-white px-4 py-3.5 text-inherit no-underline outline-none focus-visible:shadow-focus"
        >
          <span
            aria-hidden="true"
            className="grid size-12 flex-none place-items-center rounded-full bg-lime text-[17px] font-bold text-lime-foreground"
          >
            {user.displayName.slice(0, 1).toUpperCase()}
          </span>
          <span className="min-w-0 flex-1">
            <b className="block truncate text-[17px] font-semibold">{user.displayName}</b>
            <span className="block truncate text-[13px] text-[#6b6b73]">
              {plan ? `${user.email} · Plan ${plan === "pro" ? "Pro" : "Free"}` : user.email}
            </span>
          </span>
          <Strzalka />
        </Link>

        <div className="-mb-1.5 flex items-center justify-between gap-2">
          <span id="wiecej-moduly" className={ETYKIETA}>
            Moduły
          </span>
          <Link
            href="/wiecej/moduly"
            className="flex items-center gap-1 rounded-sm text-sm font-medium text-[#3f7350] no-underline outline-none focus-visible:shadow-focus"
          >
            <Plus size={16} aria-hidden="true" />
            Dodaj
          </Link>
        </div>
        <ul aria-labelledby="wiecej-moduly" className={GRUPA}>
          <li className="border-b border-black/6 last:border-b-0">
            <Link href="/hasla" className={WIERSZ}>
              <span aria-hidden="true" className={cn(KAFELEK, "bg-[#18181b] text-white")}>
                H
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-px">
                <b className="truncate text-[15px] font-medium">Hasła</b>
                <span className="truncate text-[13px] text-[#6b6b73] tabular-nums">{opisHasel}</span>
              </span>
              <Strzalka />
            </Link>
          </li>
          {pages
            .filter((p) => !p.hidden)
            .map((p) => {
              const tytul = p.title.trim() === "" ? "Bez tytułu" : p.title;
              return (
                <li key={p.id} className="border-b border-black/6 last:border-b-0">
                  <Link href={`/strony/${p.id}`} className={WIERSZ}>
                    <span
                      aria-hidden="true"
                      className={cn(KAFELEK, KOLOR[p.templateKey ?? ""] ?? "bg-[#52525b] text-white")}
                    >
                      {tytul.slice(0, 1).toUpperCase()}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-px">
                      <b className="truncate text-[15px] font-medium">{tytul}</b>
                      <span className="truncate text-[13px] text-[#6b6b73] tabular-nums">{rowsLabel(p.rowCount)}</span>
                    </span>
                    <Strzalka />
                  </Link>
                </li>
              );
            })}
        </ul>

        <span id="wiecej-aplikacja" className={cn(ETYKIETA, "mx-1 -mb-2")}>
          Aplikacja
        </span>
        <ul aria-labelledby="wiecej-aplikacja" className={GRUPA}>
          {aplikacja.map((a) => (
            <li key={a.href} className="border-b border-black/6 last:border-b-0">
              <Link href={a.href} className={WIERSZ}>
                <span aria-hidden="true" className={cn(KAFELEK, a.kolor)}>
                  {a.ikona}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-px">
                  <b className="truncate text-[15px] font-medium">{a.nazwa}</b>
                  {a.opis && <span className="truncate text-[13px] text-[#6b6b73] tabular-nums">{a.opis}</span>}
                </span>
                <Strzalka />
              </Link>
            </li>
          ))}
        </ul>

        {/* .mn-c.butter: karta planu — przy Pro jej nie ma */}
        {plan !== "pro" && (
          <Link
            href="/ustawienia/plan"
            className="flex items-center gap-3 rounded-2xl border border-lime bg-[#fefbea] px-4 py-3.5 text-inherit no-underline outline-none focus-visible:shadow-focus"
          >
            <span aria-hidden="true" className={cn(KAFELEK, "bg-[#facc15] text-[#422006]")}>
              <Star size={16} />
            </span>
            <span className="min-w-0 flex-1">
              <b className="block font-semibold">rhytm Pro</b>
              <span className="text-[13px] text-lime-foreground">Bez limitów modułów i historia ponad 90 dni</span>
            </span>
            <ChevronRight size={18} aria-hidden="true" className="flex-none text-[#a16207]" />
          </Link>
        )}
      </div>
    </div>
  );
}
