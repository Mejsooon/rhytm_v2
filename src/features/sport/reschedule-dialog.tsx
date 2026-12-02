"use client";

// „Zmień termin” dla biegu i innego sportu (siłownia ma własne okno GymPlanDialog)
import { useState } from "react";
import { toast } from "sonner";

import { Button, DatePicker, FormDialog, Switch, TimePicker, type IsoDate } from "@/components/controls";
import { rescheduleSession } from "./session-actions";
import type { SportItem } from "./model";

const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
const minuty = (g: string) => Number(g.slice(0, 2)) * 60 + Number(g.slice(3, 5));
const BLAD = "Nie udało się zapisać. Spróbuj ponownie.";

export function RescheduleDialog({
  item,
  today,
  clock,
  weekStart,
  onClose,
}: {
  item: SportItem;
  today: IsoDate;
  clock: "24" | "12";
  weekStart: "mon" | "sun";
  onClose: () => void;
}) {
  const [dzien, setDzien] = useState<IsoDate | null>(item.date);
  const [od, setOd] = useState(hhmm(item.startMin));
  const [doG, setDo] = useState(hhmm(Math.min(1439, item.startMin + (item.durationMin || 60))));
  const [wKalendarzu, setWKalendarzu] = useState(item.showInCalendar);
  const [zapis, setZapis] = useState(false);
  const zle = minuty(doG) <= minuty(od);

  async function zapisz() {
    if (!dzien || zle || zapis || !item.sessionId) return;
    setZapis(true);
    const wynik = await rescheduleSession({ id: item.sessionId, date: dzien, start: od, end: doG, showInCalendar: wKalendarzu }).catch(() => null);
    setZapis(false);
    if (wynik?.ok) {
      toast.success("Zapisano nowy termin");
      onClose();
    } else {
      toast.error(wynik && !wynik.ok ? wynik.message : BLAD);
    }
  }

  return (
    <FormDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Zmień termin treningu"
      description={item.title}
      footer={
        <>
          <Button onClick={onClose}>Anuluj</Button>
          <Button variant="primary" disabled={!dzien || zle || zapis} onClick={() => void zapisz()}>
            Zapisz termin
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-1.5 text-[13px] font-medium">
        <span>Dzień</span>
        <DatePicker ariaLabel="Data treningu" value={dzien} onChange={setDzien} today={today} weekStart={weekStart} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1.5 text-[13px] font-medium">
          <span>Od</span>
          <TimePicker ariaLabel="Od" value={od} onChange={setOd} clock={clock} />
        </div>
        <div className="flex flex-col gap-1.5 text-[13px] font-medium">
          <span>Do</span>
          <TimePicker ariaLabel="Do" value={doG} onChange={setDo} clock={clock} />
        </div>
      </div>
      {zle && <p role="alert" className="m-0 text-xs text-destructive-foreground">Koniec musi być po początku.</p>}
      <label className="flex items-center gap-2.5 text-sm">
        <Switch checked={wKalendarzu} onChange={setWKalendarzu} ariaLabel="Pokaż w kalendarzu głównym" />
        Pokaż w kalendarzu głównym jako blok
      </label>
    </FormDialog>
  );
}
