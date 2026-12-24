import ArrowDown from "lucide-react-native/icons/arrow-down";
import ArrowRight from "lucide-react-native/icons/arrow-right";
import ArrowRightLeft from "lucide-react-native/icons/arrow-right-left";
import ArrowUp from "lucide-react-native/icons/arrow-up";
import CalendarPlus from "lucide-react-native/icons/calendar-plus";
import Hand from "lucide-react-native/icons/hand";
import type { LucideIcon } from "lucide-react-native";
import MoveVertical from "lucide-react-native/icons/move-vertical";

import { Page } from "~/screens/settings/provider";

import { HelpGroup, HelpRow } from "./parts";

const GESTURES: { title: string; rows: [LucideIcon, string, string][] }[] = [
  {
    title: "Kalendarz",
    rows: [
      [Hand, "Przytrzymaj blok", "menu z pytaniem do asystenta"],
      [MoveVertical, "Przytrzymaj i przesuń", "blok zmienia godzinę"],
      [CalendarPlus, "Przytrzymaj wolne miejsce", "nowy blok o tej porze"],
      [ArrowRightLeft, "Przesuń w bok", "następny albo poprzedni dzień"],
    ],
  },
  {
    title: "Wszędzie",
    rows: [
      [ArrowDown, "Pociągnij okno w dół", "zamyka je"],
      [ArrowRight, "Przesuń od lewej krawędzi", "wraca do poprzedniego ekranu"],
      [ArrowUp, "Pociągnij asystenta w górę", "rozmowa na cały ekran"],
    ],
  },
];

export const GesturesScreen = () => (
  <Page title="Gesty" back="help">
    {GESTURES.map(({ title, rows }) => (
      <HelpGroup key={title} title={title}>
        {rows.map(([Icon, name, detail]) => (
          <HelpRow key={name} title={name} detail={detail} look={{ Icon, background: "#efefee", color: "#3f3f46" }} />
        ))}
      </HelpGroup>
    ))}
  </Page>
);
