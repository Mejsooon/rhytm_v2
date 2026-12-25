import { dm, localClock } from "@/features/travel/model";

import { Page, useSettings } from "./provider";
import { Group, SegmentRow, SettingRow } from "./rows";
import { Pick, useSheet } from "./sheets";

const CURRENCIES = [
  { value: "PLN", label: "Złoty", detail: "PLN" },
  { value: "EUR", label: "Euro", detail: "EUR" },
  { value: "USD", label: "Dolar", detail: "USD" },
  { value: "GBP", label: "Funt", detail: "GBP" },
] as const;

export function LookScreen() {
  const { data, now, set } = useSettings();
  const { show, close, sheet } = useSheet();
  const { today } = localClock(data.profile.tz, now);
  const pickCurrency = () =>
    show({
      title: "Waluta",
      body: (
        <Pick
          options={[...CURRENCIES]}
          value={data.currency}
          onPick={(currency) => {
            set("look", { currency });
            close();
          }}
        />
      ),
    });
  return (
    <>
      <Page title="Wygląd i region">
        <Group>
          <SegmentRow
            title="Godzina"
            label="Godzina"
            options={[
              { value: "24", label: "21:30" },
              { value: "12", label: "9:30 PM" },
            ]}
            value={data.clock}
            onChange={(clock) => set("look", { clock })}
          />
          <SegmentRow
            title="Tydzień zaczyna się w"
            label="Tydzień zaczyna się w"
            options={[
              { value: "mon", label: "Poniedziałek" },
              { value: "sun", label: "Niedziela" },
            ]}
            value={data.goals.week}
            onChange={(week) => set("goals", { week })}
          />
          <SettingRow title="Waluta" value={CURRENCIES.find(({ value }) => value === data.currency)?.label} onPress={pickCurrency} />
        </Group>
        <Group title="Wkrótce">
          <SettingRow title="Motyw" detail="ciemny i jak telefon wkrótce" value="jasny" />
          <SettingRow title="Język" detail="inne języki wkrótce" value="polski" />
          <SettingRow title="Data" detail="inny zapis wkrótce" value={`${dm(today)}.${today.slice(0, 4)}`} />
        </Group>
      </Page>
      {sheet}
    </>
  );
}
