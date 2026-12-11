"use client";

// „Pomoc i opinie” w pasku bocznym wg S2Help: menu, okna pomocy i skróty „?” oraz ⌘⇧K.
import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Bug, CircleCheckBig, CircleHelp, Keyboard, MessageCircle, Sparkles } from "lucide-react";
import { toast } from "sonner";

import { Button, Kbd, StatusBadge } from "@/components/controls";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { setFirstStepsHidden } from "@/features/today/actions";
import { FIRST_STEP_KEYS } from "@/features/today/first-steps-model";
import { quickHref } from "@/features/today/quick-request";
import { firstStepsCount } from "./actions";
import { FeedbackDialog, type FeedbackKind } from "./feedback-dialog";
import { WERSJA } from "./version";

const SKROTY: [string, string][] = [
  ["Szukaj", "Ctrl K"],
  ["Szybkie dodawanie", "Ctrl ⇧ K"],
  ["Schowaj pasek boczny", "Ctrl \\"],
  ["Widok dnia / tygodnia / miesiąca (Kalendarz)", "D / W / M"],
  ["Zmień nazwę strony", "F2"],
  ["Ta lista", "?"],
];

// „Co nowego”: dopisuj na górze przy większych zmianach
export const NOWOSCI = [
  { data: "11.12.2026", tytul: "Nowy ekran Dziś", opis: "Tryby dnia, szybkie dodawanie, przenoszenie bloków i podsumowanie dnia." },
  { data: "10.12.2026", tytul: "Bez widoku telefonu", opis: "Rhytm jest teraz dopracowywany na laptopa; telefon wróci osobno." },
  { data: "08.12.2026", tytul: "Dziś z potwierdzaniem bloków", opis: "Zakończone bloki czekają na Twoje „zrobione” lub „pominięte”." },
  { data: "27.11.2026", tytul: "Kosz i nowe Ustawienia", opis: "Przywracanie usuniętych stron i wierszy, ustawienia sejfu." },
  { data: "24.11.2026", tytul: "Subskrypcje z odnowieniami w kalendarzu", opis: "Nowy szablon strony. Przypomnienie dzień przed odnowieniem." },
  { data: "22.11.2026", tytul: "Strony 2.0", opis: "Filtr, sortowanie, karty i podsumowania w każdej tabeli." },
  { data: "16.11.2026", tytul: "Hasła w zaszyfrowanym sejfie", opis: "Szyfrowanie w przeglądarce hasłem głównym." },
];
export const KLUCZ_NOWOSCI = "rhytm_nowosci";

const wPolu = (cel: EventTarget | null) =>
  cel instanceof HTMLElement && cel.closest("input, textarea, select, [contenteditable='true']") !== null;

type Okno = "skroty" | "nowosci" | FeedbackKind | null;

export function HelpMenu({ email, compact = false }: { email: string; compact?: boolean }) {
  const router = useRouter();
  const sciezka = usePathname();
  const [menu, setMenu] = React.useState(false);
  const [okno, setOkno] = React.useState<Okno>(null);
  const [kroki, setKroki] = React.useState<number | null>(null);
  // Plakietka „Nowe” do pierwszego otwarcia „Co nowego” w tej przeglądarce
  const [nowe, setNowe] = React.useState(false);

  React.useEffect(() => {
    function klawisz(e: KeyboardEvent) {
      if (wPolu(e.target)) return;
      if (e.key === "?" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setOkno("skroty");
      }
      // Na Dziś ⌘⇧K obsługuje sam ekran
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.key.toLowerCase() === "k" && sciezka !== "/dzis") {
        e.preventDefault();
        router.push(quickHref("dodaj"));
      }
    }
    window.addEventListener("keydown", klawisz);
    return () => window.removeEventListener("keydown", klawisz);
  }, [router, sciezka]);

  function przelaczMenu(otwarte: boolean) {
    setMenu(otwarte);
    if (!otwarte) return;
    try {
      setNowe(localStorage.getItem(KLUCZ_NOWOSCI) !== NOWOSCI[0].data);
    } catch {
      setNowe(false);
    }
    void firstStepsCount()
      .then(setKroki)
      .catch(() => setKroki(null));
  }

  function otworz(co: Exclude<Okno, null>) {
    setMenu(false);
    setOkno(co);
    if (co !== "nowosci") return;
    try {
      localStorage.setItem(KLUCZ_NOWOSCI, NOWOSCI[0].data);
    } catch {
      // Bez magazynu plakietka zostaje
    }
  }

  // Pokazuje schowaną kartę na Dziś i tam prowadzi
  async function pierwszeKroki() {
    setMenu(false);
    const wynik = await setFirstStepsHidden(false).catch(() => null);
    if (!wynik?.ok) toast.error("Nie udało się zapisać. Spróbuj ponownie.");
    router.push("/dzis");
    router.refresh();
  }

  const zamknij = () => setOkno(null);
  const naglowek = (tytul: string, opis: string) => (
    <div className="px-5 pt-5 pb-1 pr-14">
      <DialogTitle className="font-medium tracking-[-0.01em]">{tytul}</DialogTitle>
      <p className="m-0 text-[13px] leading-[18px] text-muted-foreground">{opis}</p>
    </div>
  );
  const stopka = (
    <div className="flex justify-end gap-2 border-t border-border-soft px-5 py-3.5">
      <Button onClick={zamknij}>Zamknij</Button>
    </div>
  );
  const pozycja = "h-9 gap-2.5 rounded-md px-2.5 text-sm text-foreground";

  return (
    <>
      <DropdownMenu open={menu} onOpenChange={przelaczMenu}>
        <DropdownMenuTrigger asChild>
          {compact ? (
            <button
              type="button"
              aria-label="Pomoc i opinie"
              title="Pomoc i opinie"
              className="grid size-9 flex-none cursor-pointer place-items-center rounded-[8px] border-0 bg-transparent text-[rgba(24,24,27,.68)] outline-none hover:bg-black/[.04] hover:text-foreground focus-visible:shadow-focus"
            >
              <CircleHelp size={16} aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              className="flex h-8 flex-none cursor-pointer items-center gap-2.5 rounded-[8px] border-0 bg-transparent px-2 text-left text-sm font-medium text-[#3f3f46] outline-none hover:bg-black/[.04] hover:text-foreground focus-visible:shadow-focus"
            >
              <CircleHelp size={16} aria-hidden="true" />
              Pomoc i opinie
            </button>
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top" align="start" aria-label="Pomoc i opinie" className="w-72 rounded-[10px] p-1 shadow-pop">
          <DropdownMenuItem className={pozycja} onSelect={() => otworz("skroty")}>
            <Keyboard aria-hidden="true" />
            Skróty klawiszowe
            <Kbd className="ml-auto">?</Kbd>
          </DropdownMenuItem>
          <DropdownMenuItem className={pozycja} onSelect={() => otworz("nowosci")}>
            <Sparkles aria-hidden="true" />
            Co nowego
            {nowe && (
              <StatusBadge tone="orange" className="ml-auto">
                Nowe
              </StatusBadge>
            )}
          </DropdownMenuItem>
          <DropdownMenuItem className={pozycja} onSelect={() => void pierwszeKroki()}>
            <CircleCheckBig aria-hidden="true" />
            Pierwsze kroki
            {kroki !== null && (
              <span className="ml-auto text-xs text-muted-foreground tabular-nums">
                {kroki} / {FIRST_STEP_KEYS.length}
              </span>
            )}
          </DropdownMenuItem>
          <DropdownMenuSeparator className="mx-1.5 bg-black/[.07]" />
          <DropdownMenuItem className={pozycja} onSelect={() => otworz("idea")}>
            <MessageCircle aria-hidden="true" />
            Wyślij opinię
          </DropdownMenuItem>
          <DropdownMenuItem className={pozycja} onSelect={() => otworz("bug")}>
            <Bug aria-hidden="true" />
            Zgłoś błąd
          </DropdownMenuItem>
          <DropdownMenuSeparator className="mx-1.5 bg-black/[.07]" />
          <div className="px-2.5 py-1.5 text-xs text-muted-foreground">
            rhytm · wersja {WERSJA} ·{" "}
            <Link href="/regulamin" className="underline">
              Regulamin
            </Link>{" "}
            ·{" "}
            <Link href="/prywatnosc" className="underline">
              Prywatność
            </Link>
          </div>
        </DropdownMenuContent>
      </DropdownMenu>

      {okno === "skroty" && (
        <Dialog open onOpenChange={(o) => !o && zamknij()}>
          <DialogContent className="gap-0 p-0 sm:max-w-[520px]" aria-describedby={undefined}>
            {naglowek("Skróty klawiszowe", "Na macOS zamiast Ctrl użyj ⌘.")}
            <dl className="m-0 mt-2 px-5 pb-2">
              {SKROTY.map(([nazwa, klawisze]) => (
                <div key={nazwa} className="flex items-center justify-between gap-3 border-t border-border-soft py-2.5 first:border-t-0">
                  <dt>{nazwa}</dt>
                  <dd className="m-0">
                    <Kbd>{klawisze}</Kbd>
                  </dd>
                </div>
              ))}
            </dl>
            {stopka}
          </DialogContent>
        </Dialog>
      )}
      {okno === "nowosci" && (
        <Dialog open onOpenChange={(o) => !o && zamknij()}>
          <DialogContent className="gap-0 p-0 sm:max-w-[520px]" aria-describedby={undefined}>
            {naglowek("Co nowego", "Zmiany w rhytm z ostatnich tygodni.")}
            <ol className="relative m-0 mt-2.5 max-h-[50vh] list-none overflow-y-auto py-0 pr-5 pb-2.5 pl-9 before:absolute before:top-3.5 before:bottom-5 before:left-6 before:w-px before:bg-black/[.07]">
              {NOWOSCI.map((n) => (
                <li
                  key={n.data}
                  className="relative flex flex-col gap-0.5 pt-2 pb-3 before:absolute before:top-[13px] before:-left-4 before:size-[9px] before:rounded-[3px] before:border-2 before:border-[#3f7350] before:bg-white"
                >
                  <span className="font-mono text-[11px] text-[#8a8a86] tabular-nums">{n.data}</span>
                  <b className="font-semibold">{n.tytul}</b>
                  <span className="text-[13px] leading-[18px] text-muted-foreground">{n.opis}</span>
                </li>
              ))}
            </ol>
            {stopka}
          </DialogContent>
        </Dialog>
      )}
      {(okno === "idea" || okno === "bug" || okno === "other") && (
        <FeedbackDialog kind={okno} email={email} onClose={zamknij} />
      )}
    </>
  );
}
