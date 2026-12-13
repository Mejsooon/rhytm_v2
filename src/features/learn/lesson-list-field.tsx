"use client";

// Pole na wklejoną listę lekcji (CMLearnCourses, listV) z podglądem po wyczyszczeniu. Używa go okno i panel kursu.
import { Textarea } from "@/components/ui/textarea";
import { plPlural } from "@/features/sport/model";
import { FERR } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { cleanLessons } from "./course-model";

export const LIMIT_LEKCJI = 500;
export const ID_LISTY = "lista-lekcji";

export function LessonListField({
  value,
  onChange,
  tried,
}: {
  // Surowy tekst; do zapisu idzie cleanLessons(value)
  value: string;
  onChange: (tekst: string) => void;
  // Po próbie zapisu pusta lista to błąd
  tried: boolean;
}) {
  const lekcje = cleanLessons(value);
  const n = lekcje.length;
  const blad = n > LIMIT_LEKCJI ? `Lista ma ${n} lekcji, limit to ${LIMIT_LEKCJI}.` : tried && n === 0 ? "Wklej przynajmniej jedną lekcję." : "";
  return (
    <>
      <Textarea
        id={ID_LISTY}
        aria-label="Lista lekcji"
        placeholder={"1. Wprowadzenie\n2. Szyfry klasyczne\n3. Szyfry blokowe"}
        value={value}
        aria-invalid={blad !== ""}
        aria-describedby={blad ? `${ID_LISTY}-blad` : undefined}
        onChange={(e) => onChange(e.target.value)}
        className="field-sizing-fixed h-[132px] flex-none resize-y rounded-[6px] border-black/10 px-2.5 py-2 text-sm leading-5 aria-[invalid=true]:border-[#d92d20] aria-[invalid=true]:shadow-[0_0_0_3px_rgba(217,45,32,.12)]"
      />
      <p className="m-0 text-xs leading-4 text-[#52525b]">Jedna linia to jedna lekcja. Numery na początku i czasy na końcu usuniemy.</p>
      <div aria-live="polite" className={cn("flex flex-none flex-col gap-1 rounded-[8px] border border-black/[.07] bg-[#fafaf8] px-3 py-2.5 text-[13px] leading-5", n === 0 && "sr-only")}>
        {n > 0 && (
          <>
            <b className="font-semibold">{plPlural(n, "lekcja", "lekcje", "lekcji")}</b>
            {lekcje.slice(0, 3).map((nazwa, i) => (
              <span key={i} className="truncate text-[#52525b]">{`${i + 1}. ${nazwa || "bez nazwy"}`}</span>
            ))}
            {n > 3 && <span className="text-[#52525b]">{`i ${plPlural(n - 3, "kolejna", "kolejne", "kolejnych")}`}</span>}
          </>
        )}
      </div>
      {blad && (
        <span id={`${ID_LISTY}-blad`} role="alert" className={FERR}>
          {blad}
        </span>
      )}
    </>
  );
}
