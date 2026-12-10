"use client";

import * as React from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";

import { ActionPopover, Button, MENU_LABEL } from "@/components/controls";
import { addModule } from "@/features/pages/actions";
import { CATALOG } from "@/features/pages/catalog";
import type { PageSummary } from "@/features/pages/load-pages";
import { PageIcon } from "@/features/pages/page-icon";
import { TEMPLATES } from "@/features/pages/templates";
import { showLimit } from "@/features/plan/limits";

// „+” przy „Moduły” (NWSidebar): katalog bez modułów, które już widać w pasku — brakujące i ukryte.
// Wybór woła addModule (ukryty → odkrycie, brak → nowy moduł); nowy wiersz przychodzi z serwera (revalidatePath).
// W trakcie dodawania przycisk i pozycje są zablokowane: równoległe dodanie tego samego rodzaju kończy się błędem zapisu.
// Prośba o otwarcie menu, gdy pasek był zwinięty (menu nie było jeszcze zamontowane): czyta ją montaż
export const prosbaMenu = { otworzPrzyMontazu: false };

export function AddModuleMenu({ pages }: { pages: PageSummary[] }) {
  const [otwarte, setOtwarte] = React.useState(false);
  const [dodawanie, setDodawanie] = React.useState(false);
  React.useEffect(() => {
    if (!prosbaMenu.otworzPrzyMontazu) return;
    prosbaMenu.otworzPrzyMontazu = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- jednorazowa prośba sprzed montażu
    setOtwarte(true);
  }, []);
  // „Dodaj moduł” z ⌘K (zdarzenie rhytm:dodaj-modul) otwiera to menu
  React.useEffect(() => {
    const otworz = () => setOtwarte(true);
    window.addEventListener("rhytm:dodaj-modul", otworz);
    return () => window.removeEventListener("rhytm:dodaj-modul", otworz);
  }, []);
  const doDodania = CATALOG.filter((m) => !pages.some((p) => p.templateKey === m.key && !p.hidden));

  async function dodaj(key: (typeof CATALOG)[number]["key"]) {
    setDodawanie(true);
    const wynik = await addModule(key).catch(() => null);
    setDodawanie(false);
    if (wynik?.ok) {
      setOtwarte(false);
      return;
    }
    if (!showLimit(wynik)) toast.error(wynik?.message ?? "Nie udało się zapisać. Spróbuj ponownie.");
  }

  return (
    <ActionPopover
      open={otwarte}
      onOpenChange={setOtwarte}
      width={232}
      className="flex flex-col p-1"
      ariaLabel="Dodaj moduł"
      trigger={
        <Button
          variant="ghost"
          size="xs"
          icon
          aria-label="Dodaj moduł"
          title="Dodaj moduł"
          aria-haspopup="menu"
          disabled={dodawanie}
          className="text-muted-foreground aria-expanded:bg-black/[.06] aria-expanded:text-foreground"
        >
          <Plus size={14} aria-hidden="true" />
        </Button>
      }
    >
      <div className={MENU_LABEL}>Dodaj moduł</div>
      <div role="menu" aria-label="Dostępne moduły" className="flex flex-col">
        {doDodania.map((m) => (
          <button
            key={m.key}
            type="button"
            role="menuitem"
            disabled={dodawanie}
            onClick={() => void dodaj(m.key)}
            className="flex w-full cursor-pointer items-start gap-2.5 rounded-[8px] border-0 bg-transparent px-2 py-[7px] text-left font-[inherit] outline-none hover:bg-accent focus-visible:bg-accent disabled:cursor-wait disabled:opacity-60"
          >
            {/* Kafelek ikony 28 px, tło #f4f4f5 */}
            <span className="grid size-7 flex-none place-items-center rounded-[8px] bg-[#f4f4f5] text-[#3f3f46]">
              <PageIcon icon={TEMPLATES[m.key].icon} size={16} />
            </span>
            <span className="flex min-w-0 flex-col gap-px">
              <b className="font-medium text-foreground">{TEMPLATES[m.key].name}</b>
              <small className="text-xs leading-[1.35] text-muted-foreground">{m.desc}</small>
            </span>
          </button>
        ))}
        {doDodania.length === 0 && (
          <div className="px-2 pt-2.5 pb-3 text-[13px] text-muted-foreground">Masz już wszystkie dostępne moduły.</div>
        )}
      </div>
    </ActionPopover>
  );
}
