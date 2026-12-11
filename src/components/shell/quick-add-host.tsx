"use client";

// „Szybkie dodawanie” nad każdym ekranem (CMPanelQuick): Ctrl/⌘ ⇧ K albo zdarzenie okna `rhytm:szybko`
// (z `detail.tekst` jako tekstem startowym) otwiera okno bez zmiany trasy. Dane okna ładuje akcja serwera
// przy każdym otwarciu (świeże „dziś” i sen); okno widać od razu, a zapis i rozpoznanie czekają na dane.
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { QuickAddDialog } from "@/features/today/quick-add-dialog";
import { loadQuickAddData } from "@/features/today/quick-add-data";
import { quickHref } from "@/features/today/quick-request";

type Dane = Awaited<ReturnType<typeof loadQuickAddData>>;

export function QuickAddHost() {
  const router = useRouter();
  // Numer otwarcia: przyjmujemy tylko odpowiedź bieżącego otwarcia, a nowe otwarcie przemontowuje okno
  const licznik = useRef(0);
  // Otwarte okno (numer i tekst startowy) albo null, gdy zamknięte
  const [okno, setOkno] = useState<{ n: number; tekst: string } | null>(null);
  const [dane, setDane] = useState<Dane | null>(null);
  // Otwarte okno dla skrótu (bez czekania na render): ponowne Ctrl ⇧ K nie kasuje wpisanego tekstu
  const otwarte = useRef(false);
  useEffect(() => {
    otwarte.current = okno !== null;
  }, [okno]);

  useEffect(() => {
    function otworz(start: string) {
      otwarte.current = true;
      const n = ++licznik.current;
      setOkno({ n, tekst: start });
      setDane(null);
      void loadQuickAddData()
        .catch((): Dane => ({ ok: false, message: "Nie udało się wczytać danych. Spróbuj ponownie." }))
        .then((wynik) => {
          if (n === licznik.current) setDane(wynik);
        });
    }
    const klawisz = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (!otwarte.current) otworz("");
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

  if (okno === null) return null;
  if (dane !== null && !dane.ok) {
    return (
      <Dialog open onOpenChange={(o) => !o && setOkno(null)}>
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
      key={okno.n}
      // Do przyjścia danych zastępcze wartości: okno ich nie pokazuje ani nie zapisuje (wczytuje)
      wczytuje={dane === null}
      today={dane?.today ?? "2000-01-01"}
      nowMin={dane?.nowMin ?? 0}
      templates={dane?.templates ?? []}
      kinds={dane?.kinds ?? []}
      sleepLogs={dane?.sleepLogs ?? []}
      initialText={okno.tekst}
      onClose={() => setOkno(null)}
      onFullForm={(typ) => {
        setOkno(null);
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
