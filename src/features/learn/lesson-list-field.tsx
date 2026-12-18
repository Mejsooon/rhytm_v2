"use client";

import { Textarea } from "@/components/ui/textarea";
import { plPlural } from "@/features/sport/model";
import { FERR } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { cleanLessons } from "./course-model";

export const LESSON_LIMIT = 500;
export const LIST_ID = "lesson-list";

export function LessonListField({
  value,
  onChange,
  tried,
}: {
  // Raw text; cleanLessons(value) is what gets saved
  value: string;
  onChange: (text: string) => void;
  tried: boolean;
}) {
  const lessons = cleanLessons(value);
  const n = lessons.length;
  const error = n > LESSON_LIMIT ? `Lista ma ${n} lekcji, limit to ${LESSON_LIMIT}.` : tried && n === 0 ? "Wklej przynajmniej jedną lekcję." : "";
  return (
    <>
      <Textarea
        id={LIST_ID}
        aria-label="Lista lekcji"
        placeholder={"1. Wprowadzenie\n2. Szyfry klasyczne\n3. Szyfry blokowe"}
        value={value}
        aria-invalid={error !== ""}
        aria-describedby={error ? `${LIST_ID}-error` : undefined}
        onChange={(e) => onChange(e.target.value)}
        className="field-sizing-fixed h-[132px] flex-none resize-y rounded-[6px] border-black/10 px-2.5 py-2 text-sm leading-5 aria-[invalid=true]:border-[#d92d20] aria-[invalid=true]:shadow-[0_0_0_3px_rgba(217,45,32,.12)]"
      />
      <p className="m-0 text-xs leading-4 text-[#52525b]">Jedna linia to jedna lekcja. Numery na początku i czasy na końcu usuniemy.</p>
      <div aria-live="polite" className={cn("flex flex-none flex-col gap-1 rounded-[8px] border border-black/[.07] bg-[#fafaf8] px-3 py-2.5 text-[13px] leading-5", n === 0 && "sr-only")}>
        {n > 0 && (
          <>
            <b className="font-semibold">{plPlural(n, "lekcja", "lekcje", "lekcji")}</b>
            {lessons.slice(0, 3).map((name, i) => (
              <span key={i} className="truncate text-[#52525b]">{`${i + 1}. ${name || "bez nazwy"}`}</span>
            ))}
            {n > 3 && <span className="text-[#52525b]">{`i ${plPlural(n - 3, "kolejna", "kolejne", "kolejnych")}`}</span>}
          </>
        )}
      </div>
      {error && (
        <span id={`${LIST_ID}-error`} role="alert" className={FERR}>
          {error}
        </span>
      )}
    </>
  );
}
