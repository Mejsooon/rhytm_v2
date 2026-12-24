import { Toggle } from "~/components/toggle";

import { kindGroups } from "./model";
import { Page, useSettings } from "./provider";
import { Group } from "./rows";

export function KindsScreen() {
  const { data, set } = useSettings();
  return (
    <Page title="Rodzaje powiadomień" back="Powiadomienia" lead="Wybrane znajdziesz też pod dzwonkiem na Dziś.">
      {kindGroups(data).map(({ title, kinds }) => (
        <Group key={title} title={title}>
          {kinds.map(({ key, title: label, detail }) => (
            <Toggle key={key} inCard label={label} detail={detail} isOn={data.notifications.settings[key]} onChange={(isOn) => set("notifications", { [key]: isOn })} />
          ))}
        </Group>
      ))}
    </Page>
  );
}
