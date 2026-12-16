"use client";

// „Wygląd i region”: działa format godziny i waluta. Motyw, język i format daty czekają na swoje etapy (decyzja Mejsona z 16.12:
// wiersze są widoczne, nieaktywne i mają dopisek „wkrótce”).
import { saveClock, saveGoals } from "./actions";
import { useAutosave } from "./autosave";
import { Pick, Pill, Row, RowError, Section, Seg } from "./section";

const WALUTY = [
  { value: "PLN", label: "PLN — złoty" },
  { value: "EUR", label: "EUR — euro" },
  { value: "USD", label: "USD — dolar" },
  { value: "GBP", label: "GBP — funt" },
] as const;
export type Currency = (typeof WALUTY)[number]["value"];

export function AppearanceCard({ clock, currency }: { clock: "24" | "12"; currency: Currency }) {
  const { value, set, error } = useAutosave<{ clock: "24" | "12"; currency: Currency }>({ clock, currency }, async (p) => {
    if (p.clock !== undefined) {
      const w = await saveClock(p.clock);
      if (!w.ok) return w;
    }
    return p.currency === undefined ? { ok: true } : saveGoals({ currency: p.currency });
  });
  const wkrotce = <Pill tone="gray">wkrótce</Pill>;

  return (
    <Section testId="karta-wyglad" nr="05" title="Wygląd i region" description="Zmiany działają od razu na tym koncie.">
      <Row title="Motyw" description="Na razie tylko jasny" muted>
        {wkrotce}
        <Seg
          label="Motyw"
          disabled
          value="light"
          options={[
            { value: "light", label: "Jasny" },
            { value: "dark", label: "Ciemny" },
            { value: "system", label: "Systemowy" },
          ]}
        />
      </Row>
      <Row title="Język" description="Interfejs, e-maile i powiadomienia" muted>
        {wkrotce}
        <Pick label="Język" disabled value="pl" options={[{ value: "pl", label: "Polski" }]} />
      </Row>
      <Row title="Format godziny" description={`Na przykład ${value.clock === "24" ? "21:30" : "9:30 PM"}`}>
        <Seg
          label="Format godziny"
          mono
          value={value.clock}
          onChange={(v) => set({ clock: v })}
          options={[
            { value: "24", label: "24 h" },
            { value: "12", label: "12 h" },
          ]}
        />
      </Row>
      <Row title="Format daty" description="Na przykład 17.11.2026" muted>
        {wkrotce}
        <Seg
          label="Format daty"
          mono
          disabled
          value="dmy"
          options={[
            { value: "dmy", label: "17.11.2026" },
            { value: "iso", label: "2026-11-17" },
          ]}
        />
      </Row>
      <Row title="Waluta" description="Pieniądze i Podróże">
        <Pick label="Waluta" value={value.currency} onChange={(v) => set({ currency: v })} options={WALUTY} />
      </Row>
      <RowError>{error}</RowError>
    </Section>
  );
}
