"use client";

// „Szybkie dodawanie” nad każdym ekranem (CMPanelQuick): Ctrl/⌘ ⇧ K albo zdarzenie okna `rhytm:szybko`
// (z `detail.tekst` jako tekstem startowym) otwiera okno bez zmiany trasy. Dane okna ładuje akcja serwera
// przy otwarciu; ostatnie dane zostają, więc kolejne otwarcie jest natychmiastowe i tylko je odświeża.
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { QuickAddDialog } from "@/features/today/quick-add-dialog";
import { loadQuickAddData } from "@/features/today/quick-add-data";
import { quickHref } from "@/features/today/quick-request";

type Dane = Awaited<ReturnType<typeof loadQuickAddData>>;

export function QuickAddHost() {
  const router = useRouter();
  // Tekst startowy otwartego okna albo null, gdy zamknięte
  const [tekst, setTekst] = useState<string | null>(null);
  const [dane, setDane] = useState<Dane | null>(null);

  useEffect(() => {
    function otworz(start: string) {
      setTekst(start);
      void loadQuickAddData()
        .catch((): Dane => ({ ok: false, message: "Nie udało się wczytać danych. Spróbuj ponownie." }))
        // Błąd odświeżenia nie zabiera okna, które już ma dane
        .then((wynik) => setDane((stare) => (wynik.ok || !stare?.ok ? wynik : stare)));
    }
    const klawisz = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        otworz("");
      }
    };
    const zdarzenie = (e: Event) => otworz((e as CustomEvent<{ tekst?: string }>).detail?.tekst ?? "");
    window.addEventListener("keydown", klawisz);
    window.addEventListener("rhytm:szybko", zdarzenie);
    return () => {
      window.removeEventListener("keydown", klawisz);
      window.removeEventListener("rhytm:szybko", zdarzenie);
    };
  }, []);

  if (tekst === null || dane === null) return null;
  if (!dane.ok) {
    return (
      <Dialog open onOpenChange={(o) => !o && setTekst(null)}>
        <DialogContent aria-describedby={undefined} className="top-[120px] translate-y-0 sm:max-w-[620px]">
          <DialogTitle>Szybkie dodawanie</DialogTitle>
          <p role="alert" className="m-0 text-sm text-destructive-foreground">
            {dane.message}
          </p>
        </DialogContent>
      </Dialog>
    );
  }
  return (
    <QuickAddDialog
      today={dane.today}
      nowMin={dane.nowMin}
      templates={dane.templates}
      kinds={dane.kinds}
      sleepLogs={dane.sleepLogs}
      initialText={tekst}
      onClose={() => setTekst(null)}
      onFullForm={(typ) => {
        setTekst(null);
        // Pełny formularz to okno na Dziś (z innych ekranów przejście na Dziś z otwartym oknem)
        router.push(
          quickHref(
            typ === "run" ? "bieg" : typ === "gym" ? "trening" : typ === "other" ? "aktywnosc" : typ === "sleep" ? "sen" : typ === "habit" ? "nawyk" : "blok",
          ),
        );
      }}
    />
  );
}
