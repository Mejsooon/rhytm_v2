import Bike from "lucide-react-native/icons/bike";
import Dumbbell from "lucide-react-native/icons/dumbbell";
import Flower2 from "lucide-react-native/icons/flower-2";
import Footprints from "lucide-react-native/icons/footprints";
import type { LucideIcon } from "lucide-react-native";
import Mountain from "lucide-react-native/icons/mountain";
import Target from "lucide-react-native/icons/target";
import Waves from "lucide-react-native/icons/waves";
import { useState } from "react";

import { Button } from "~/components/button";
import { Field } from "~/components/field";
import { Toggle } from "~/components/toggle";
import { useToast } from "~/components/toast";
import { isOnline } from "~/data/network";

import { sessionsText, stepGoal, stepRun } from "./model";
import { Page, useSettings } from "./provider";
import { Group, IconTile, SettingRow, StepRow, TextAction, type Tint } from "./rows";
import { useSheet } from "./sheets";

// By the keys the account saves: "run", "gym" or the name in lower case
const LOOKS = new Map<string, [LucideIcon, Tint]>([
  ["run", [Footprints, "green"]],
  ["gym", [Dumbbell, "blue"]],
  ["rower", [Bike, "orange"]],
  ["pływanie", [Waves, "sea"]],
  ["joga", [Flower2, "purple"]],
  ["wspinaczka", [Mountain, "gray"]],
]);
const tileOf = (key: string) => {
  const [Icon, tint] = LOOKS.get(key) ?? [Target, "gray"];
  return <IconTile Icon={Icon} tint={tint} />;
};
const OWN_KEYS = new Map([
  ["bieganie", "run"],
  ["siłownia", "gym"],
]);
const upperFirst = (text: string) => text.charAt(0).toLocaleUpperCase("pl") + text.slice(1);

export function SportScreen() {
  const toast = useToast();
  const { data, set } = useSettings();
  const { show, close, sheet } = useSheet();
  const { sports, sportKinds, run } = data;
  const nameOf = (key: string) => (key === "run" ? "Bieganie" : key === "gym" ? "Siłownia" : (sportKinds.find(({ name }) => name.toLowerCase() === key)?.name ?? upperFirst(key)));
  const keys = ["run", "gym", ...Object.keys(sports).filter((key) => key !== "run" && key !== "gym")];
  const toAdd = sportKinds.filter(({ name }) => !(name.toLowerCase() in sports));

  // Without any sport Today and Sport would have nothing to show
  const update = (key: string, patch: Partial<(typeof sports)[string]>) => {
    const next = { ...sports, [key]: { ...(sports[key] ?? { on: true, goal: null }), ...patch } };
    if (!Object.values(next).some(({ on }) => on)) return toast("Zostaw co najmniej jeden sport");
    set("sports", { sports: next });
  };
  const add = (name: string) => {
    const typed = name.trim().toLowerCase();
    const key = OWN_KEYS.get(typed) ?? typed;
    update(key, { on: true });
    if (isOnline()) toast(`Dodano: ${nameOf(key)}`);
  };
  const addOther = () =>
    show({
      title: "Inny sport",
      subtitle: "Pojawi się w filtrze w Sporcie.",
      body: (
        <OtherSport
          onAdd={(name) => {
            close();
            add(name);
          }}
        />
      ),
    });

  const goalRow = (key: string) => {
    const goal = key === "run" ? (run.kmOn ? run.km : null) : (sports[key]?.goal ?? null);
    const step = (by: 1 | -1) => () => (key === "run" ? set("run", stepRun(run, by)) : update(key, { goal: stepGoal(goal, by) }));
    return (
      <StepRow
        title="Cel w tygodniu"
        about={nameOf(key)}
        value={goal === null ? "bez celu" : key === "run" ? `${String(goal).replace(".", ",")} km` : sessionsText(goal)}
        canLess={goal !== null}
        canMore={goal === null || goal < (key === "run" ? 300 : 14)}
        onLess={step(-1)}
        onMore={step(1)}
      />
    );
  };

  return (
    <>
      <Page title="Twój sport" lead="Zaznacz, co trenujesz. Od tego zależy filtr w Sporcie.">
        {keys.map((key) => {
          const isOn = sports[key]?.on ?? false;
          return (
            <Group key={key} isTight inset={isOn && key !== "gym" ? 66 : undefined}>
              <Toggle inCard label={nameOf(key)} detail={!isOn ? "nie liczy się do celów" : key === "gym" ? "liczy się do celu „Treningi”" : undefined} leading={tileOf(key)} isOn={isOn} onChange={(on) => update(key, { on })} />
              {isOn && key !== "gym" && goalRow(key)}
            </Group>
          );
        })}
        <Group title="Dodaj" inset={66}>
          {toAdd.map(({ name }) => (
            <SettingRow key={name} title={name} leading={tileOf(name.toLowerCase())} trailing={<TextAction label="Dodaj" about={name} onPress={() => add(name)} />} />
          ))}
          <SettingRow title="Inny" detail="np. żagle" leading={tileOf("")} trailing={<TextAction label="Wpisz" about="inny sport" onPress={addOther} />} />
        </Group>
      </Page>
      {sheet}
    </>
  );
}

function OtherSport({ onAdd }: { onAdd: (name: string) => void }) {
  const [name, setName] = useState("");
  const isReady = name.trim() !== "";
  return (
    <>
      <Field autoFocus label="Nazwa sportu" placeholder="np. żagle" value={name} onChange={setName} maxLength={40} />
      <Button label={isReady ? "Dodaj sport" : "Wpisz nazwę"} disabled={!isReady} onPress={() => onAdd(name)} />
    </>
  );
}
