"use client";

// Okno „Nowa kategoria” kalendarza (web) wg CMCalendar open="category": shadcn Dialog (zagnieżdżony nad oknem
// bloku), nazwa z błędem duplikatu, kolor jako RadioGroup kółek (zajęte wyblakłe, ale do wyboru), podgląd bloku
// i chipu. Ustawienia — CategoryDialog.
import type { CSSProperties } from "react";
import { useState } from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { createCategory } from "@/features/categories/actions";
import type { NewCategory } from "@/features/categories/category-dialog";
import { CATEGORY_COLORS } from "@/features/categories/colors";

const LBL = "block font-mono text-[10.5px] font-normal tracking-[.07em] text-[#71717a] uppercase";
const BTN = "h-9 rounded-[6px] border-black/10 bg-white px-4 shadow-xs hover:bg-[#f4f4f5] hover:text-foreground";
const BTN_P = "h-9 rounded-[6px] px-4 hover:bg-[#27272a]";

export function NewCategoryDialog({
  usedColors,
  names,
  onSaved,
  onCancel,
}: {
  // Kolory istniejących kategorii: wyblakłe, ale nadal do wyboru
  usedColors: string[];
  // Nazwy istniejących kategorii (duplikat bez względu na wielkość liter to błąd)
  names: string[];
  onSaved: (category: NewCategory) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState("");
  // Domyślnie pierwszy wolny kolor
  const [color, setColor] = useState<string>(
    (CATEGORY_COLORS.find((c) => !usedColors.includes(c.hex)) ?? CATEGORY_COLORS[0]).hex,
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  const nazwa = name.trim();
  const duplikat = nazwa !== "" && names.some((n) => n.toLowerCase() === nazwa.toLowerCase());

  async function zapisz() {
    if (nazwa === "" || duplikat || pending) return;
    setPending(true);
    setError("");
    const wynik = await createCategory({ name: nazwa, color });
    setPending(false);
    if (!wynik.ok) {
      setError(wynik.message);
      return;
    }
    toast(`Dodano kategorię „${nazwa}”`);
    onSaved({ id: wynik.id ?? "", name: nazwa, color });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onCancel()}>
      <DialogContent className="flex max-h-[calc(100vh-48px)] w-[min(440px,calc(100vw-32px))] flex-col gap-0 rounded-[10px] border-black/[.07] p-0 text-sm shadow-[0_10px_15px_-3px_rgba(0,0,0,.1),0_4px_6px_-4px_rgba(0,0,0,.1)] sm:max-w-none">
        <div className="flex-none px-5 pt-5 pr-14 pb-1">
          <DialogTitle className="m-0 mb-0.5 text-lg leading-6 tracking-[-.01em]">Nowa kategoria</DialogTitle>
          <DialogPrimitive.Description className="m-0 text-[13px] leading-[18px] text-[#52525b]">
            Kolor kropki w kalendarzu i w filtrach.
          </DialogPrimitive.Description>
        </div>
        <div className="flex min-h-0 flex-col gap-2 overflow-y-auto px-5 py-3.5">
          <div className="mb-1.5 flex flex-col gap-1.5">
          <label className="flex flex-col gap-1.5">
            <span className={LBL}>Nazwa</span>
            <Input
              value={name}
              maxLength={30}
              autoFocus
              placeholder="np. Angielski"
              aria-invalid={duplikat}
              aria-describedby={duplikat ? "blad-nazwy-kategorii" : undefined}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && zapisz()}
              className="h-9 rounded-[6px] text-sm aria-invalid:border-[#d92d20] aria-invalid:shadow-[0_0_0_3px_rgba(217,45,32,.12)]"
            />
          </label>
            {duplikat && <span id="blad-nazwy-kategorii" className="text-xs text-[#b42318]">Taka kategoria już jest.</span>}
          </div>
          <div className="mb-1.5 flex flex-col gap-1.5">
            <span className={LBL}>Kolor</span>
            <RadioGroup
              aria-label="Kolor"
              value={color}
              onValueChange={setColor}
              className="flex flex-wrap gap-2"
            >
              {CATEGORY_COLORS.map((c) => {
                const zajety = usedColors.includes(c.hex);
                return (
                  <RadioGroupItem
                    key={c.hex}
                    value={c.hex}
                    aria-label={`Kolor ${c.name.toLowerCase()}${zajety ? " (już używany)" : ""}`}
                    // .swb: kółko 30 px, zajęte wyblakłe; wybrane z ciemnym pierścieniem (kropka shadcn schowana)
                    className={`size-[30px] cursor-pointer rounded-full border-0 bg-(--kolor) shadow-[0_0_0_2px_#fff] transition-[box-shadow,transform] hover:scale-[1.08] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring focus-visible:ring-0 data-[state=checked]:opacity-100 data-[state=checked]:shadow-[0_0_0_2px_#fff,0_0_0_4px_#18181b] [&_svg]:hidden ${zajety ? "opacity-[.32]" : ""}`}
                    style={{ "--kolor": c.hex } as CSSProperties}
                  />
                );
              })}
            </RadioGroup>
            <span className="text-xs text-[#52525b]">wyblakłe są już zajęte, ale można je wybrać</span>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className={LBL}>Podgląd</span>
            {/* .prev: mini blok w odcieniu koloru i chip filtra */}
            <div className="flex items-center gap-2.5 rounded-[12px] border border-dashed border-[#e4e4e7] bg-[#fafafa] p-3">
              <span
                className="flex min-w-0 flex-1 flex-col gap-0.5 rounded-[8px] border px-2.5 py-2 text-xs"
                style={{
                  background: `color-mix(in srgb, ${color} 8%, white)`,
                  borderColor: `color-mix(in srgb, ${color} 26%, white)`,
                  color: `color-mix(in srgb, ${color} 55%, black)`,
                }}
              >
                <b className="flex items-center gap-1.5 font-semibold">
                  <span aria-hidden="true" className="size-[7px] flex-none rounded-full" style={{ background: color }} />
                  {nazwa || "Nowa kategoria"}
                </b>
                <small className="text-xs tabular-nums opacity-80">18:00–19:00</small>
              </span>
              <span className="inline-flex h-[30px] flex-none items-center gap-1.5 rounded-[6px] border border-black/10 bg-white px-2.5 text-[13px] font-medium text-[#3f3f46] shadow-xs">
                <span aria-hidden="true" className="size-[7px] flex-none rounded-full" style={{ background: color }} />
                {nazwa || "Nowa kategoria"}
                <span className="ml-1 font-mono text-[#52525b] tabular-nums">0</span>
              </span>
            </div>
          </div>
        </div>
        <div className="flex flex-none flex-wrap items-center justify-end gap-2 border-t border-black/[.07] px-5 py-3.5">
          {error && (
            <p role="alert" className="mr-auto text-xs text-destructive-foreground">
              {error}
            </p>
          )}
          <Button type="button" variant="outline" onClick={onCancel} className={BTN}>
            Anuluj
          </Button>
          <Button type="button" onClick={zapisz} disabled={nazwa === "" || duplikat || pending} className={BTN_P}>
            Dodaj kategorię
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
