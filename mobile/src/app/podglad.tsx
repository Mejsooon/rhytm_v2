import { useState } from "react";
import { View } from "react-native";

import { requireUpdate } from "~/api/call";
import { Button } from "~/components/button";
import { CardList, Row } from "~/components/card";
import { Place } from "~/components/place";
import { Sheet } from "~/components/sheet";
import { Txt } from "~/components/text";
import { useToast } from "~/components/toast";
import { colors } from "~/theme";
import { sampleWeek } from "~/utils/sample-week";

const clock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

// Development only: shared parts and the code shared with the web in one place
export default function PreviewScreen() {
  const [open, setOpen] = useState(false);
  const toast = useToast();
  return (
    <Place title="Podgląd części">
      <View style={{ gap: 14 }}>
        <CardList>
          {sampleWeek().map((o) => (
            <Row key={o.key} title={o.title} detail={`${o.date}, ${clock(o.startMin)}–${clock(o.startMin + o.durationMin)}`} />
          ))}
        </CardList>
        <Button label="Otwórz arkusz" onPress={() => setOpen(true)} />
        <Button label="Pokaż „Cofnij”" kind="quiet" onPress={() => toast("Blok przeniesiony", () => toast("Cofnięto"))} />
        <Button label="Za stara wersja" kind="quiet" onPress={requireUpdate} />
        <Button label="Nieaktywny" disabled onPress={() => {}} />
      </View>
      <Sheet open={open} onClose={() => setOpen(false)} title="Bieg 10 km">
        <Txt color={colors.secondary}>Przeciągnij w dół, dotknij tła albo X.</Txt>
        <Button label="Gotowe" onPress={() => setOpen(false)} />
      </Sheet>
    </Place>
  );
}
