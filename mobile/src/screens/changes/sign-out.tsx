import { useState } from "react";

import { signOut } from "~/auth/session";
import { Button } from "~/components/button";
import { Sheet } from "~/components/sheet";
import { Txt } from "~/components/text";
import { isQueueLoaded, useUnsent } from "~/data/changes";
import { isWorkoutsLoaded, useUnsentWorkouts } from "~/data/workouts";
import { colors } from "~/theme";

import { describeUnsent } from "./describe";

// Every button that signs out goes through here, because unsent changes are lost with the account
export function useSignOut() {
  const changes = useUnsent();
  const workouts = useUnsentWorkouts();
  const unsent = changes + workouts;
  const [isAsking, setAsking] = useState(false);
  return {
    hasUnsent: unsent > 0,
    // Without a warning nothing may be lost: it waits for the same account
    signOut: () => (unsent > 0 ? setAsking(true) : void signOut({ keepChanges: !isQueueLoaded() || !isWorkoutsLoaded() })),
    question: (
      <Sheet open={isAsking} onClose={() => setAsking(false)} title="Masz niewysłane zmiany">
        <Txt color={colors.secondary}>{describeUnsent(changes, workouts)}</Txt>
        <Button label="Zostań" onPress={() => setAsking(false)} />
        <Button label="Wyloguj mimo to" kind="quiet" onPress={() => void signOut()} />
      </Sheet>
    ),
  };
}
