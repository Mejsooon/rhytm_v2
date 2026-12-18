"use client";

// The question about reminders above the first block of a new account. Only "Przypominaj" opens the browser permission.
// "Nie teraz" hides the question in this browser; the step stays on the first steps list.
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { usePushDevice } from "@/features/notifications/use-push-device";

const STORAGE_KEY = "rhytm_przypomnienia_pozniej";

export function ReminderPrompt({ title }: { title: string }) {
  const router = useRouter();
  const { status, error, busy, enable } = usePushDevice();
  // No question until the browser storage is read, so it does not flash for someone who has put it off
  const [postponed, setPostponed] = useState(true);
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage exists only in the browser
      setPostponed(localStorage.getItem(STORAGE_KEY) === "1");
    } catch {
      setPostponed(false);
    }
  }, []);

  const [asked, setAsked] = useState(false);
  useEffect(() => {
    if (!asked || status !== "on") return;
    toast("Przypomnienia włączone");
    router.refresh();
  }, [asked, status, router]);

  // A browser without push, permission denied or already on: nothing to ask about
  if (postponed || status !== "off") return null;

  return (
    <div role="group" aria-label="Przypomnienia" className="mx-6 mt-3 mb-3.5 flex items-center gap-2 rounded-[8px] bg-[#eef4ef] py-3 pr-3.5 pl-4">
      <span className="min-w-0 flex-1">
        <b className="block font-medium text-[#1d3527]">Przypomnieć 5 minut przed „{title}”?</b>
        <small role={error ? "alert" : undefined} className={error ? "text-[13px] text-[#b42318]" : "text-[13px] text-[#52525b]"}>
          {error ?? "Przeglądarka zapyta o zgodę. Wyłączysz to w Ustawieniach."}
        </small>
      </span>
      <Button
        size="sm"
        className="h-8 px-3"
        disabled={busy}
        onClick={() => {
          setAsked(true);
          void enable();
        }}
      >
        Przypominaj
      </Button>
      <Button
        variant="ghost"
        size="sm"
        className="h-8 px-3"
        onClick={() => {
          setPostponed(true);
          try {
            localStorage.setItem(STORAGE_KEY, "1");
          } catch {
            // Without storage the question comes back on the next visit
          }
        }}
      >
        Nie teraz
      </Button>
    </div>
  );
}
