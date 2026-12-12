"use client";

// Odroczone usunięcie bloku z „Cofnij” (makiety NWDeleteBlockDialog / MNDeleteBlock: „Przez 5 sekund możesz cofnąć”).
// Blok znika od razu, akcja serwera rusza po `delayMs` albo przy zamknięciu karty i odmontowaniu widoku.
// Cofnięcie przed upływem czasu anuluje akcję. Błąd akcji przywraca blok i pokazuje toast.
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import type { IsoDate } from "@/components/controls/calendar-math";
import type { ActionResult } from "@/lib/action-result";
import type { Occurrence } from "./occurrences";
import type { Scope } from "./scope";

export type DeleteJob = {
  id: string;
  blockId: string;
  // Oryginalna data wystąpienia (z klucza), od której liczy się zakres
  date: IsoDate;
  scope: Scope;
};

const BLAD_ZAPISU = "Nie udało się zapisać. Spróbuj ponownie.";

// Czy wystąpienie jest objęte zadaniem usunięcia (zakres „to”, „to i następne”, „wszystkie”)
export function isHiddenByJob(o: Occurrence, j: DeleteJob): boolean {
  if (o.blockId !== j.blockId) return false;
  const oryginalna = o.key.slice(o.blockId.length + 1);
  if (j.scope === "all") return true;
  return j.scope === "following" ? oryginalna >= j.date : oryginalna === j.date;
}

// Zadanie: dowolny obiekt z `id` (Kalendarz: DeleteJob, Sport: treningi i szkic wpisu)
export function useDeferredDelete<J extends { id: string } = DeleteJob>({
  delayMs = 5000,
  commit,
  onCommitted,
}: {
  delayMs?: number;
  commit: (job: J) => Promise<ActionResult>;
  onCommitted?: (job: J) => void;
}) {
  // Ukryte: oczekujące na akcję i już wykonane (po odświeżeniu danych ich wystąpień i tak nie ma)
  const [hidden, setHidden] = useState<J[]>([]);
  const czeka = useRef(
    new Map<string, { job: J; timer: ReturnType<typeof setTimeout>; toastId: string | number }>(),
  );
  const commitRef = useRef(commit);
  const onCommittedRef = useRef(onCommitted);
  useEffect(() => {
    commitRef.current = commit;
    onCommittedRef.current = onCommitted;
  });

  // Usunięcia już wysłane, żeby flush na nie poczekał; true = udane
  const wyslane = useRef(new Set<Promise<boolean>>());

  const run = useCallback((id: string) => {
    const wpis = czeka.current.get(id);
    if (!wpis) return;
    clearTimeout(wpis.timer);
    czeka.current.delete(id);
    // Toast z „Cofnij” znika razem z wykonaniem usunięcia (sonner wstrzymuje odliczanie przy najechaniu)
    toast.dismiss(wpis.toastId);
    const praca = (async () => {
      let wynik: ActionResult;
      try {
        wynik = await commitRef.current(wpis.job);
      } catch {
        wynik = { ok: false, message: BLAD_ZAPISU };
      }
      if (!wynik.ok) {
        setHidden((h) => h.filter((j) => j.id !== id));
        toast.error(wynik.message || BLAD_ZAPISU);
        return false;
      }
      onCommittedRef.current?.(wpis.job);
      return true;
    })();
    wyslane.current.add(praca);
    void praca.finally(() => wyslane.current.delete(praca));
  }, []);

  const undo = useCallback((id: string) => {
    const wpis = czeka.current.get(id);
    if (!wpis) return;
    clearTimeout(wpis.timer);
    czeka.current.delete(id);
    setHidden((h) => h.filter((j) => j.id !== id));
  }, []);

  const schedule = useCallback(
    (job: J, label: string) => {
      setHidden((h) => [...h, job]);
      const timer = setTimeout(() => run(job.id), delayMs);
      const toastId = toast(label, {
        duration: delayMs,
        action: { label: "Cofnij", onClick: () => undo(job.id) },
      });
      czeka.current.set(job.id, { job, timer, toastId });
    },
    [delayMs, run, undo],
  );

  // Wykonuje oczekujące i czeka także na wysłane wcześniej; false = któreś się nie udało (toast już jest)
  const flush = useCallback(async () => {
    for (const id of [...czeka.current.keys()]) run(id);
    return (await Promise.all(wyslane.current)).every(Boolean);
  }, [run]);

  // Zamknięcie karty i odmontowanie widoku wykonują oczekujące usunięcia od razu
  useEffect(() => {
    const naZamkniecie = () => void flush();
    window.addEventListener("pagehide", naZamkniecie);
    return () => {
      window.removeEventListener("pagehide", naZamkniecie);
      void flush();
    };
  }, [flush]);

  return { hidden, schedule, undo, flush };
}
