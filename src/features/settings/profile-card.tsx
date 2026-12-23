"use client";

import * as React from "react";

import { Input } from "@/components/ui/input";
import { profileSchema } from "@/features/profile/schemas";
import { useHealthConsent } from "@/features/health/health-gate";
import { FERR, FLD, LBL, INPUT } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { saveProfile } from "./actions";
import { useAutosave } from "./autosave";
import { AvatarRow } from "./avatar-row";
import { Pick, RowError, Section } from "./section";

export type ProfileValues = { name: string; tz: string; kg: string; cm: string };

const FIELDS = [
  { key: "name", column: "display_name", label: "Wyświetlana nazwa" },
  { key: "kg", column: "weight_kg", label: "Waga", unit: "kg" },
  { key: "cm", column: "height_cm", label: "Wzrost", unit: "cm" },
] as const;

// The profile card: a field saves by itself when it is valid; a bad value stays on the screen with a message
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
  // The field text while typing: the saved value ("Jan " → "Jan", "72," → "72") does not replace it under the fingers
  const [draft, setDraft] = React.useState<Partial<Record<"name" | "kg" | "cm", string>>>({});
  const id = React.useId();
  const health = useHealthConsent();

  const field = ({ key, column, label, unit }: (typeof FIELDS)[number] & { unit?: string }) => {
    const text = draft[key] ?? value[key];
    const error = draft[key] === undefined ? undefined : profileSchema.shape[column].safeParse(text).error?.issues[0]?.message;
    return (
      <label className={FLD}>
        <span className={LBL}>{label}</span>
        <span className="relative block">
          <Input
            value={text}
            inputMode={key === "name" ? undefined : key === "kg" ? "decimal" : "numeric"}
            aria-invalid={error !== undefined || undefined}
            aria-describedby={error ? `${id}-${key}` : undefined}
            onChange={(e) => {
              const v = e.target.value;
              setDraft((prev) => ({ ...prev, [key]: v }));
              if (profileSchema.shape[column].safeParse(v).success) set({ [key]: v });
            }}
            // A bad text stays with its message
            onBlur={() => !error && setDraft((prev) => ({ ...prev, [key]: undefined }))}
            className={cn(INPUT, "w-full", key === "name" ? "font-sans" : "pr-9 text-[13px]")}
          />
          {unit && (
            <em aria-hidden="true" className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 font-mono text-xs text-muted-foreground not-italic">
              {unit}
            </em>
          )}
        </span>
        {error && (
          <span id={`${id}-${key}`} role="alert" className={FERR}>
            {error}
          </span>
        )}
      </label>
    );
  };

  return (
    <Section
      testId="profile-card"
      nr="02"
      title="Profil"
      description={`Imię i zdjęcie widać w pasku bocznym.${health ? " Z wagi liczymy kcal treningów i cele makro." : ""}`}
    >
      {/* The photo has its own save; the initial comes from the saved name */}
      <AvatarRow userId={userId} avatarUrl={avatarUrl} displayName={saved.name} />
      <div className="grid grid-cols-2 gap-4 border-t border-black/[.07] px-6 pt-4 pb-5">
        {field(FIELDS[0])}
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
        {health && field(FIELDS[1])}
        {health && field(FIELDS[2])}
      </div>
      <RowError>{error}</RowError>
    </Section>
  );
}
