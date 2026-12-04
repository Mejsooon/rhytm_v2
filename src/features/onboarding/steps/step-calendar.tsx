// Krok 3: „Masz już kalendarz?” (NWOnboardingFlow). Połączenie z Google jeszcze nie działa (decyzja Mejsona 1),
// więc karta ma plakietkę „wkrótce” i nieaktywne „Połącz”; krok zapisuje tylko postęp.
import { Button, StatusBadge } from "@/components/controls";
import { StepHeader } from "./step-header";

export function StepCalendar() {
  return (
    <>
      <StepHeader
        title="Masz już kalendarz?"
        subtitle="Pokażemy Twoje wydarzenia obok bloków, żeby nic się nie nakładało. Tylko do odczytu, niczego nie zmienimy."
      />
      <div
        role="group"
        aria-label="Google Calendar"
        className="flex items-center gap-3 rounded-xl border border-black/10 bg-white px-3.5 py-3"
      >
        <span
          aria-hidden="true"
          className="grid size-7 flex-none place-items-center rounded-[8px] border border-black/[.12] bg-white text-[13px] font-bold text-[#4285f4]"
        >
          G
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex items-center gap-2 font-medium">
            Google Calendar
            <StatusBadge tone="gray">wkrótce</StatusBadge>
          </span>
          <span className="text-[13px] text-muted-foreground">Najczęściej używany</span>
        </span>
        <Button variant="primary" size="sm" disabled>
          Połącz
        </Button>
      </div>
      <p className="m-0 text-[13px] text-muted-foreground">
        Bez połączenia też wszystko działa. Kalendarz podłączysz później w Ustawieniach › Kalendarz.
      </p>
    </>
  );
}
