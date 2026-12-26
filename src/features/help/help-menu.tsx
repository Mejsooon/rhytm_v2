"use client";

// ⌘⇧K is handled by QuickAddHost
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bug, CircleCheckBig, CircleHelp, Keyboard, MessageCircle, Sparkles } from "lucide-react";
import { toast } from "sonner";

import { Button, Kbd } from "@/components/controls";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { APP_NAME } from "@/lib/brand";
import { desktopBridge } from "@/lib/desktop";
import { setFirstStepsHidden } from "@/features/today/actions";
import { firstStepsCount } from "./actions";
import { FeedbackDialog, type FeedbackKind } from "./feedback-dialog";
import { VERSION } from "./version";

const SHORTCUTS: [string, string][] = [
  ["Szukaj", "Ctrl K"],
  ["Szybkie dodawanie", "Ctrl ⇧ K"],
  ["Schowaj pasek boczny", "Ctrl \\"],
  ["Widok dnia / tygodnia / miesiąca (Kalendarz)", "D / W / M"],
  ["Zmień nazwę strony", "F2"],
  ["Ta lista", "?"],
];

const DESKTOP_SHORTCUTS: [string, string][] = [
  ["Dodaj blok", "Ctrl ⇧ B"],
  ["Zapisz bieg", "Ctrl ⇧ R"],
];

// Add larger changes at the top: the first date decides whether the badge is shown
export const NEWS = [
  { date: "11.12.2026", title: "Nowy ekran Dziś", description: "Tryby dnia, szybkie dodawanie, przenoszenie bloków i podsumowanie dnia." },
  { date: "10.12.2026", title: "Bez widoku telefonu", description: `${APP_NAME} jest teraz dopracowywany na laptopa; telefon wróci osobno.` },
  { date: "08.12.2026", title: "Dziś z potwierdzaniem bloków", description: "Zakończone bloki czekają na Twoje „zrobione” lub „pominięte”." },
  { date: "27.11.2026", title: "Kosz i nowe Ustawienia", description: "Przywracanie usuniętych stron i wierszy, ustawienia sejfu." },
  { date: "24.11.2026", title: "Subskrypcje z odnowieniami w kalendarzu", description: "Nowy szablon strony. Przypomnienie dzień przed odnowieniem." },
  { date: "22.11.2026", title: "Strony 2.0", description: "Filtr, sortowanie, karty i podsumowania w każdej tabeli." },
  { date: "16.11.2026", title: "Hasła w zaszyfrowanym sejfie", description: "Szyfrowanie w przeglądarce hasłem głównym." },
];
export const NEWS_STORAGE_KEY = "rhytm_nowosci";

const inTextField = (target: EventTarget | null) =>
  target instanceof HTMLElement && target.closest("input, textarea, select, [contenteditable='true']") !== null;

type HelpDialog = "shortcuts" | "news" | FeedbackKind | null;

export function HelpMenu({ email, compact = false }: { email: string; compact?: boolean }) {
  const router = useRouter();
  const [menu, setMenu] = React.useState(false);
  const [dialog, setDialog] = React.useState<HelpDialog>(null);
  const [steps, setSteps] = React.useState<{ done: number; total: number } | null>(null);
  const [hasNews, setHasNews] = React.useState(false);

  React.useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (inTextField(e.target)) return;
      if (e.key === "?" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setDialog("shortcuts");
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  function toggleMenu(open: boolean) {
    setMenu(open);
    if (!open) return;
    try {
      setHasNews(localStorage.getItem(NEWS_STORAGE_KEY) !== NEWS[0].date);
    } catch {
      setHasNews(false);
    }
    void firstStepsCount()
      .then(setSteps)
      .catch(() => setSteps(null));
  }

  function openDialog(next: Exclude<HelpDialog, null>) {
    setMenu(false);
    setDialog(next);
    if (next !== "news") return;
    try {
      localStorage.setItem(NEWS_STORAGE_KEY, NEWS[0].date);
    } catch {
      // Without storage the badge stays
    }
  }

  async function showFirstSteps() {
    setMenu(false);
    const result = await setFirstStepsHidden(false).catch(() => null);
    if (!result?.ok) toast.error("Nie udało się zapisać. Spróbuj ponownie.");
    router.push("/dzis");
    router.refresh();
  }

  const close = () => setDialog(null);
  const header = (title: string, description: string) => (
    <div className="px-5 pt-5 pb-1 pr-14">
      <DialogTitle className="font-medium tracking-[-0.01em]">{title}</DialogTitle>
      <p className="m-0 text-[13px] leading-[18px] text-muted-foreground">{description}</p>
    </div>
  );
  const footer = (
    <div className="flex justify-end gap-2 border-t border-border-soft px-5 py-3.5">
      <Button onClick={close}>Zamknij</Button>
    </div>
  );
  const itemClass = "h-9 gap-2.5 rounded-md px-2.5 text-sm text-foreground";

  return (
    <>
      <DropdownMenu open={menu} onOpenChange={toggleMenu}>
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
          <DropdownMenuItem className={itemClass} onSelect={() => openDialog("shortcuts")}>
            <Keyboard aria-hidden="true" />
            Skróty klawiszowe
            <Kbd className="ml-auto">?</Kbd>
          </DropdownMenuItem>
          <DropdownMenuItem className={itemClass} onSelect={() => openDialog("news")}>
            <Sparkles aria-hidden="true" />
            Co nowego
            {hasNews && (
              <span className="ml-auto inline-flex h-[22px] items-center rounded-[4px] bg-[#f6e7a6] px-2 text-xs font-medium text-[#3d3206]">
                Nowe
              </span>
            )}
          </DropdownMenuItem>
          <DropdownMenuItem className={itemClass} onSelect={() => void showFirstSteps()}>
            <CircleCheckBig aria-hidden="true" />
            Pierwsze kroki
            {steps !== null && steps.total > 0 && (
              <span className="ml-auto text-xs text-muted-foreground tabular-nums">
                {steps.done} / {steps.total}
              </span>
            )}
          </DropdownMenuItem>
          <DropdownMenuSeparator className="mx-1.5 bg-black/[.07]" />
          <DropdownMenuItem className={itemClass} onSelect={() => openDialog("idea")}>
            <MessageCircle aria-hidden="true" />
            Wyślij opinię
          </DropdownMenuItem>
          <DropdownMenuItem className={itemClass} onSelect={() => openDialog("bug")}>
            <Bug aria-hidden="true" />
            Zgłoś błąd
          </DropdownMenuItem>
          <DropdownMenuSeparator className="mx-1.5 bg-black/[.07]" />
          <div className="px-2.5 py-1.5 text-xs text-muted-foreground">
            {APP_NAME} · wersja {VERSION} ·{" "}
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

      {dialog === "shortcuts" && (
        <Dialog open onOpenChange={(o) => !o && close()}>
          <DialogContent className="gap-0 p-0 sm:max-w-[520px]" aria-describedby={undefined}>
            {header("Skróty klawiszowe", "Na macOS zamiast Ctrl użyj ⌘.")}
            <dl className="m-0 mt-2 px-5 pb-2">
              {(desktopBridge() ? SHORTCUTS.toSpliced(2, 0, ...DESKTOP_SHORTCUTS) : SHORTCUTS).map(([name, keys]) => (
                <div key={name} className="flex items-center justify-between gap-3 border-t border-border-soft py-2.5 first:border-t-0">
                  <dt>{name}</dt>
                  <dd className="m-0">
                    <Kbd>{keys}</Kbd>
                  </dd>
                </div>
              ))}
            </dl>
            {footer}
          </DialogContent>
        </Dialog>
      )}
      {dialog === "news" && (
        <Dialog open onOpenChange={(o) => !o && close()}>
          <DialogContent className="gap-0 p-0 sm:max-w-[520px]" aria-describedby={undefined}>
            {header("Co nowego", `Zmiany w ${APP_NAME} z ostatnich tygodni.`)}
            <ol className="relative m-0 mt-2.5 max-h-[50vh] list-none overflow-y-auto py-0 pr-5 pb-2.5 pl-9 before:absolute before:top-3.5 before:bottom-5 before:left-6 before:w-px before:bg-black/[.07]">
              {NEWS.map((n) => (
                <li
                  key={n.date}
                  className="relative flex flex-col gap-0.5 pt-2 pb-3 before:absolute before:top-[13px] before:-left-4 before:size-[9px] before:rounded-[3px] before:border-2 before:border-[#3f7350] before:bg-white"
                >
                  <span className="font-mono text-xs text-muted-foreground tabular-nums">{n.date}</span>
                  <b className="font-semibold">{n.title}</b>
                  <span className="text-[13px] leading-[18px] text-muted-foreground">{n.description}</span>
                </li>
              ))}
            </ol>
            {footer}
          </DialogContent>
        </Dialog>
      )}
      {(dialog === "idea" || dialog === "bug" || dialog === "other") && (
        <FeedbackDialog kind={dialog} email={email} onClose={close} />
      )}
    </>
  );
}
