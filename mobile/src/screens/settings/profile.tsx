import { type ImagePickerAsset, launchImageLibraryAsync } from "expo-image-picker";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { run } from "~/auth/session";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { useToast } from "~/components/toast";
import { isOnline } from "~/data/network";
import { colors } from "~/theme";

import { Avatar } from "./avatar";
import { checkName, checkRange } from "./model";
import { Page, useSettings } from "./provider";
import { Group, InputRow, SettingRow } from "./rows";
import { Pick, useSheet } from "./sheets";

const checkWeight = checkRange(30, 250, "kg");
const checkHeight = checkRange(120, 230, "cm");
// 2 MB as base64
const MOST_LETTERS = 2_796_200;

export function ProfileScreen() {
  const toast = useToast();
  const { data, set, send } = useSettings();
  const { show, close, sheet } = useSheet();
  const [isBusy, setBusy] = useState(false);
  const { profile, timezones, avatarUrl } = data;
  const zone = timezones.find(({ value }) => value === profile.tz);

  // shortcut: a large photo is only pressed harder, not made smaller; resize it when people hit the limit
  async function pickPhoto() {
    if (!isOnline()) return toast("Do tego potrzebujesz internetu.");
    let photo: ImagePickerAsset | undefined;
    try {
      photo = (await launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.4, base64: true })).assets?.[0];
    } catch {
      return toast("Nie udało się otworzyć zdjęć.");
    }
    const base64 = photo?.base64;
    if (!base64) return;
    if (base64.length > MOST_LETTERS) return toast("Zdjęcie jest za duże, zmieści się do 2 MB.");
    setBusy(true);
    await send(() => run("savePhoto", base64), () => toast("Zdjęcie zmienione"), { waits: true });
    setBusy(false);
  }
  const removePhoto = () => void send(() => run("removePhoto"), () => toast("Zdjęcie usunięte"), { waits: true });

  const pickZone = () =>
    show({
      title: "Strefa czasowa",
      body: (
        <Pick
          options={timezones.map(({ value, city, offset }) => ({ value, label: city, detail: offset }))}
          value={profile.tz}
          onPick={(tz) => {
            set("profile", { tz });
            close();
          }}
        />
      ),
    });

  return (
    <>
      <Page title="Profil" lead="Imię i zdjęcie widzisz tylko Ty. Zdjęcie w JPG albo PNG, do 2 MB.">
        <View style={styles.photo}>
          <Avatar name={profile.name} url={avatarUrl} size={96} />
          <View style={styles.actions}>
            <Press disabled={isBusy} onPress={() => void pickPhoto()} style={styles.action}>
              <Txt variant="bodyStrong" color={colors.link}>
                {isBusy ? "Wysyłam zdjęcie" : avatarUrl ? "Zmień zdjęcie" : "Dodaj zdjęcie"}
              </Txt>
            </Press>
            {avatarUrl && !isBusy && (
              <Press accessibilityLabel="Usuń zdjęcie" onPress={removePhoto} style={styles.action}>
                <Txt variant="bodyStrong" color={colors.danger}>
                  Usuń
                </Txt>
              </Press>
            )}
          </View>
        </View>
        <Group>
          <InputRow title="Nazwa" value={profile.name} check={checkName} onChange={(name) => set("profile", { name })} maxLength={40} />
        </Group>
        {data.hasHealth && (
          <Group note="Z wagi liczymy kcal z treningów i cele makro.">
            <InputRow title="Waga" unit="kg" value={profile.kg} check={checkWeight} onChange={(kg) => set("profile", { kg })} keyboardType="decimal-pad" maxLength={6} />
            <InputRow title="Wzrost" unit="cm" value={profile.cm} check={checkHeight} onChange={(cm) => set("profile", { cm })} keyboardType="decimal-pad" maxLength={5} />
          </Group>
        )}
        <Group>
          <SettingRow title="Strefa czasowa" value={zone?.city ?? profile.tz} onPress={pickZone} />
        </Group>
      </Page>
      {sheet}
    </>
  );
}

const styles = StyleSheet.create({
  photo: { alignItems: "center", gap: 4, paddingBottom: 20 },
  actions: { flexDirection: "row", gap: 12 },
  action: { minHeight: 44, paddingHorizontal: 8, justifyContent: "center" },
});
