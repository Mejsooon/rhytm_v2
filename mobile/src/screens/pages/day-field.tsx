import { formatDatePl, type IsoDate } from "@/components/controls/calendar-math";

import { Card } from "~/components/card";
import { Expandable, useFold } from "~/components/form-rows";
import { MonthPicker } from "~/screens/calendar/month-picker";

// A day chosen from a month, which opens under its row
export function DayField({ label, value, today, isOpen = false, onChange }: { label: string; value: string; today: string; isOpen?: boolean; onChange: (day: string) => void }) {
  const fold = useFold(isOpen ? "day" : null);
  return (
    <Card>
      <Expandable label={label} value={value ? formatDatePl(value) : "Wybierz"} isOpen={fold.open !== null} onToggle={fold.toggle("day")}>
        <MonthPicker
          value={(value || null) as IsoDate | null}
          today={today as IsoDate}
          weekStart="mon"
          onChange={(day) => {
            onChange(day);
            fold.setOpen(null);
          }}
        />
      </Expandable>
    </Card>
  );
}
