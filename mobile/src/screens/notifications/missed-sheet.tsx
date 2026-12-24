import { useState } from "react";
import { View } from "react-native";

import type { TodayBlock } from "@/features/today/status-model";

import { Button } from "~/components/button";
import { CardList, Row } from "~/components/card";
import { RadioMark } from "~/components/choices";
import { Sheet } from "~/components/sheet";
import type { Calendar, LoadedCalendar } from "~/screens/calendar/model";
import { busyWithout } from "~/screens/today/day";
import { proposalsFor } from "~/screens/today/summary";
import { proposalDay } from "~/screens/today/term";
import { useBlockActions } from "~/screens/today/use-block-actions";
import { clockText, dayText, spanText } from "~/screens/today/words";

type Props = { data: LoadedCalendar; calendar: Calendar; refresh: () => Promise<void>; block: TodayBlock; isOpen: boolean; onClose: () => void; onSaved: () => void };

// "Niezrobiony" under a question: another time for the whole block, or none
export function MissedSheet({ data, calendar, refresh, block, isOpen, onClose, onSaved }: Props) {
  const { today, busy } = calendar;
  const { clock } = data.profile;
  const actions = useBlockActions(data, calendar, refresh, () => {
    onClose();
    onSaved();
  });
  // Counted once: a minute later they would change under the finger
  const [proposals] = useState(() => proposalsFor(block, busyWithout(busy, block), calendar, clock));
  const [chosen, setChosen] = useState(0);
  // After the last proposal
  const slot = proposals.at(chosen);
  const options = [
    ...proposals.map(({ date, startMin, why }) => ({ title: `${proposalDay(date, today)}, ${spanText(startMin, block.durationMin, clock)}`, detail: why })),
    { title: "Nie przenoś", detail: "zostanie zapisany jako niezrobiony" },
  ];
  return (
    <Sheet open={isOpen} onClose={onClose} title="Niezrobiony" subtitle={block.title}>
      <View accessibilityRole="radiogroup" accessibilityLabel="Co z blokiem">
        <CardList>
          {options.map(({ title, detail }, i) => (
            <Row key={title} title={title} detail={detail} accessibilityRole="radio" accessibilityState={{ checked: chosen === i }} onPress={() => setChosen(i)} trailing={<RadioMark isOn={chosen === i} />} />
          ))}
        </CardList>
      </View>
      <Button
        label={slot ? `Przenieś na ${dayText(slot.date, today)}, ${clockText(slot.startMin, clock)}` : "Zostaw jako niezrobiony"}
        onPress={() => (slot ? void actions.move(block, { date: slot.date, startMin: slot.startMin }, "all") : actions.leave(block, null))}
      />
    </Sheet>
  );
}
