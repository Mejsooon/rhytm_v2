"use client";

import * as React from "react";

import { saveTalkSwitch } from "@/features/assistant/actions";
import { useHealthConsent } from "@/features/health/health-gate";
import { useAutosave } from "./autosave";
import { Row, RowError, Toggle } from "./section";

export type TalkSettings = { habitReviewOn: boolean; returnsOn: boolean; memoryOn: boolean };

const SWITCHES: { key: keyof TalkSettings; title: string; description: string }[] = [
  { key: "habitReviewOn", title: "Przegląd nawyków raz w miesiącu", description: "Rozmowa o tym, co nie idzie: zmienić, odłożyć czy odpuścić. Możesz powiedzieć „nie chcę o tym rozmawiać”." },
  { key: "returnsOn", title: "Wracaj do ustaleń", description: "Gdy coś ustalicie, asystent zapyta po kilku dniach, jak poszło. Najwyżej jedna karta na Dziś." },
  { key: "memoryOn", title: "Pamiętaj wcześniejsze rozmowy", description: "Asystent może wrócić do tego, co padło w innych rozmowach." },
];

// A save of its own for each switch, so a failed one does not turn the others back
function TalkSwitch({ name, title, description, isOn, disabled }: { name: keyof TalkSettings; title: string; description: string; isOn: boolean; disabled: boolean }) {
  const { value, set, error } = useAutosave({ isOn }, (patch) => saveTalkSwitch(name, patch.isOn!));
  return (
    <>
      <Row title={title} description={<span className="whitespace-normal">{description}</span>}>
        <Toggle label={title} checked={value.isOn} disabled={disabled} onChange={(next) => set({ isOn: next })} />
      </Row>
      <RowError>{error}</RowError>
    </>
  );
}

// talk: all off without a consent
export function TalkSwitches({ talk, hasConsent, readsHabits }: { talk: TalkSettings; hasConsent: boolean; readsHabits: boolean }) {
  const health = useHealthConsent();
  return SWITCHES.map(({ key, title, description }) => (
    <TalkSwitch
      key={key}
      name={key}
      title={title}
      description={
        key === "habitReviewOn" && hasConsent && !readsHabits
          ? "Żeby przegląd działał, asystent musi móc czytać Nawyki i sen."
          : key === "memoryOn" && !health
            ? "Pamięć działa tylko ze zgodą na dane o zdrowiu. Włączysz ją w zakładce Konto."
            : description
      }
      isOn={talk[key]}
      disabled={!hasConsent || (key === "memoryOn" && !health)}
    />
  ));
}
