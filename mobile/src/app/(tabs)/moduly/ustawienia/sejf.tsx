import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import { Button } from "~/components/button";
import { Place } from "~/components/place";
import { BackPill } from "~/components/round-buttons";
import { Group, SettingRow } from "~/screens/settings/rows";
import { runFaceTrial, runTrial, type Step } from "~/vault/trial";

// Until the vault screens exist: whether this phone can open a vault from the web and the other way round
export default function VaultTrialScreen() {
  const router = useRouter();
  const [steps, setSteps] = useState<Step[]>([]);
  const [isBusy, setBusy] = useState(false);
  const start = async () => {
    setBusy(true);
    const results = await runTrial();
    setSteps(results);
    setSteps([...results, await runFaceTrial()]);
    setBusy(false);
  };
  return (
    <Place title="Próba sejfu" lead="Sprawdzi na wymyślonych danych, czy sejf z komputera otworzy się na tym telefonie i odwrotnie. Twoich haseł nie rusza. Na końcu telefon może dwa razy poprosić o twarz albo odcisk palca." left={<BackPill label="Ustawienia" accessibilityLabel="Wróć do ustawień" onPress={() => router.back()} />}>
      <View style={{ gap: 24 }}>
        <Button label={isBusy ? "Sprawdzam…" : "Sprawdź"} disabled={isBusy} onPress={() => void start()} />
        {steps.length > 0 && (
          <Group>
            {steps.map(({ name, isGood, detail }) => (
              <SettingRow key={name} title={name} detail={detail} value={isGood === null ? "nie sprawdzono" : isGood ? "działa" : "nie działa"} isWrong={isGood === false} />
            ))}
          </Group>
        )}
      </View>
    </Place>
  );
}
