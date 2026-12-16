"use client";

import * as React from "react";

import { Input } from "@/components/ui/input";
import { profileSchema } from "@/features/profile/schemas";
import { FERR, FLD, LBL, POLE } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { saveProfile } from "./actions";
import { useAutosave } from "./autosave";
import { AvatarRow } from "./avatar-row";
import { Pick, RowError, Section } from "./section";

export type ProfileValues = { name: string; tz: string; kg: string; cm: string };

const POLA = [
  { klucz: "name", kolumna: "display_name", etykieta: "Wyświetlana nazwa" },
  { klucz: "kg", kolumna: "weight_kg", etykieta: "Waga", jednostka: "kg" },
  { klucz: "cm", kolumna: "height_cm", etykieta: "Wzrost", jednostka: "cm" },
] as const;

// Karta „Profil”: pole zapisuje się samo, gdy jest poprawne; błędna wartość zostaje na ekranie z komunikatem
export function ProfileCard({
  saved,
  timezones,
  userId,
  avatarUrl,
}: {
  saved: ProfileValues;
  userId: string;
  avatarUrl: string | null;
  timezones: { value: string; city: string; offset: string }[];
}) {
  const { value, set, error } = useAutosave<ProfileValues>(saved, (p) =>
    saveProfile({
      ...(p.name !== undefined && { display_name: p.name }),
      ...(p.tz !== undefined && { timezone: p.tz }),
      ...(p.kg !== undefined && { weight_kg: p.kg }),
      ...(p.cm !== undefined && { height_cm: p.cm }),
    }),
  );
  // Tekst pola w trakcie pisania: zapisana wartość („Jan ” → „Jan”, „72,” → „72”) nie podmienia go pod palcami
  const [szkic, setSzkic] = React.useState<Partial<Record<"name" | "kg" | "cm", string>>>({});
  const id = React.useId();

  const pole = ({ klucz, kolumna, etykieta, jednostka }: (typeof POLA)[number] & { jednostka?: string }) => {
    const tekst = szkic[klucz] ?? value[klucz];
    const blad = szkic[klucz] === undefined ? undefined : profileSchema.shape[kolumna].safeParse(tekst).error?.issues[0]?.message;
    return (
      <label className={FLD}>
        <span className={LBL}>{etykieta}</span>
        <span className="relative block">
          <Input
            value={tekst}
            inputMode={klucz === "name" ? undefined : klucz === "kg" ? "decimal" : "numeric"}
            aria-invalid={blad !== undefined || undefined}
            aria-describedby={blad ? `${id}-${klucz}` : undefined}
            onChange={(e) => {
              const v = e.target.value;
              setSzkic((z) => ({ ...z, [klucz]: v }));
              if (profileSchema.shape[kolumna].safeParse(v).success) set({ [klucz]: v });
            }}
            // Błędny tekst zostaje z komunikatem
            onBlur={() => !blad && setSzkic((z) => ({ ...z, [klucz]: undefined }))}
            className={cn(POLE, "w-full", klucz === "name" ? "font-sans" : "pr-9 text-[13px]")}
          />
          {jednostka && (
            <em aria-hidden="true" className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 font-mono text-[11.5px] text-muted-foreground not-italic">
              {jednostka}
            </em>
          )}
        </span>
        {blad && (
          <span id={`${id}-${klucz}`} role="alert" className={FERR}>
            {blad}
          </span>
        )}
      </label>
    );
  };

  return (
    <Section
      testId="karta-profil"
      nr="02"
      title="Profil"
      description="Imię i zdjęcie widać w pasku bocznym. Z wagi liczymy kcal treningów i cele makro."
    >
      {/* Zdjęcie ma własny zapis; inicjał z zapisanej nazwy */}
      <AvatarRow userId={userId} avatarUrl={avatarUrl} displayName={saved.name} />
      <div className="grid grid-cols-2 gap-4 border-t border-black/[.07] px-6 pt-4 pb-5">
        {pole(POLA[0])}
        <div className={FLD}>
          <span className={LBL}>Strefa czasowa</span>
          <Pick
            label="Strefa czasowa"
            width="100%"
            className="h-9"
            value={value.tz}
            onChange={(tz) => set({ tz })}
            options={timezones.map((t) => ({ value: t.value, label: t.city, hint: t.offset }))}
          />
        </div>
        {pole(POLA[1])}
        {pole(POLA[2])}
      </div>
      <RowError>{error}</RowError>
    </Section>
  );
}
