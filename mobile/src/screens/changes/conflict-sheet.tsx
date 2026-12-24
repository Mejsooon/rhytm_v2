import { useEffect, useState } from "react";
import { AppState } from "react-native";

import { Button } from "~/components/button";
import { CardList, Row } from "~/components/card";
import { useAnySheet } from "~/components/open-sheets";
import { Sheet } from "~/components/sheet";
import { Txt } from "~/components/text";
import { resolve, useConflicts } from "~/data/changes";
import { colors } from "~/theme";

import { describeMoment, describeState } from "./describe";

// The same thing changed on this phone and elsewhere. Closed without a choice, it asks again when the app comes back.
export function ConflictSheet({ isAllowed }: { isAllowed: boolean }) {
  const [first] = useConflicts();
  const anySheet = useAnySheet();
  const [isPutOff, setPutOff] = useState(false);
  // Stays drawn while the sheet slides away
  const [shown, setShown] = useState<typeof first>();
  const [isOpen, setOpen] = useState(false);

  const canOpen = first !== undefined && isAllowed && !isPutOff;
  if (isOpen && (!canOpen || first[0] !== shown?.[0])) setOpen(false);
  if (!isOpen && canOpen && !anySheet) {
    setShown(first);
    setOpen(true);
  }

  useEffect(() => {
    const app = AppState.addEventListener("change", (state) => state === "active" && setPutOff(false));
    return () => app.remove();
  }, []);

  if (!shown) return null;
  const [key, entry] = shown;
  return (
    <Sheet open={isOpen} onClose={() => setPutOff(true)} title="Która wersja zostaje?">
      <Txt color={colors.secondary}>„{entry.title}” ma inny stan tutaj, a inny na drugim urządzeniu.</Txt>
      <CardList>
        <Row title={describeState(entry, entry.target)} detail={`Ten telefon · ${describeMoment(entry.at)}`} />
        <Row title={describeState(entry, entry.conflict!)} detail="Inne urządzenie" />
      </CardList>
      <Button label="Zostaw z tego telefonu" onPress={() => resolve(key, true)} />
      <Button label="Zostaw z innego urządzenia" kind="quiet" onPress={() => resolve(key, false)} />
    </Sheet>
  );
}
