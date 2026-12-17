"use client";

// Pytanie o przypomnienia nad pierwszym blokiem nowego konta (CMEmptyToday .rm-q). Dopiero „Przypominaj” otwiera zgodę
// przeglądarki. „Nie teraz” chowa pytanie w tej przeglądarce; krok zostaje na liście „Pierwsze kroki”.
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { usePushDevice } from "@/features/notifications/use-push-device";

const KLUCZ = "rhytm_przypomnienia_pozniej";

export function ReminderPrompt({ title }: { title: string }) {
  const router = useRouter();
  const { status: stan, error: blad, busy: zajety, enable: wlacz } = usePushDevice();
  // Do odczytu z przeglądarki pytania nie ma, więc nie mignie komuś, kto je już odłożył
  const [pozniej, setPozniej] = useState(true);
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage jest dopiero w przeglądarce
      setPozniej(localStorage.getItem(KLUCZ) === "1");
    } catch {
      setPozniej(false);
    }
  }, []);

  const [pytano, setPytano] = useState(false);
  useEffect(() => {
    if (!pytano || stan !== "on") return;
    toast("Przypomnienia włączone");
    router.refresh();
  }, [pytano, stan, router]);

  // Przeglądarka bez pusha, odmowa albo już włączone: nie ma o co pytać
  if (pozniej || stan !== "off") return null;

  return (
    <div role="group" aria-label="Przypomnienia" className="mx-6 mt-3 mb-3.5 flex items-center gap-2 rounded-[8px] bg-[#eef4ef] py-3 pr-3.5 pl-4">
      <span className="min-w-0 flex-1">
        <b className="block font-medium text-[#1d3527]">Przypomnieć 5 minut przed „{title}”?</b>
        <small role={blad ? "alert" : undefined} className={blad ? "text-[13px] text-[#b42318]" : "text-[13px] text-[#52525b]"}>
          {blad ?? "Przeglądarka zapyta o zgodę. Wyłączysz to w Ustawieniach."}
        </small>
      </span>
      <Button
        size="sm"
        className="h-8 px-3"
        disabled={zajety}
        onClick={() => {
          setPytano(true);
          void wlacz();
        }}
      >
        Przypominaj
      </Button>
      <Button
        variant="ghost"
        size="sm"
        className="h-8 px-3"
        onClick={() => {
          setPozniej(true);
          try {
            localStorage.setItem(KLUCZ, "1");
          } catch {
            // Bez magazynu zapytamy przy następnym wejściu
          }
        }}
      >
        Nie teraz
      </Button>
    </div>
  );
}
