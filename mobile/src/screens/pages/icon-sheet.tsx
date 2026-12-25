import ImageUp from "lucide-react-native/icons/image-up";
import { useEffect, useMemo, useRef, useState } from "react";
import { FlatList, StyleSheet, View } from "react-native";

import { formatIcon, ICON_COLORS, parseIcon } from "@/features/pages/icons";
import type { PhoneFiles } from "@/features/phone/contract";

import { run } from "~/auth/session";
import { Button } from "~/components/button";
import { Card } from "~/components/card";
import { Segments } from "~/components/choices";
import { FilePicker } from "~/components/import-parts";
import { Press } from "~/components/press";
import { SearchField } from "~/components/search-field";
import { Txt } from "~/components/text";
import { isOnline } from "~/data/network";
import { useScreen } from "~/data/screens";
import { SAVE_ERROR } from "~/data/use-send";
import { colors, fonts } from "~/theme";
import type { PickedFile } from "~/utils/pick-file";

import { type IconGroup, type IconLine, iconGroups, IN_ROW, labelOf, linesOfIcons } from "./icon-model";
import { PageIcon } from "./page-icon";
import { type PagesSheet, usePages } from "./provider";
import { NO_RECENT, readRecent, rememberIcon } from "./recent-icons";

type Tab = "lucide" | "emoji" | "own";
const TABS: { value: Tab; label: string }[] = [
  { value: "lucide", label: "Ikony" },
  { value: "emoji", label: "Emoji" },
  { value: "own", label: "Własna" },
];
// 1 MB in base64
const MOST_BYTES = 1024 * 1024;

// `onSave`: "" removes the icon. `isQuiet`: a new color of the same one, which leaves the sheet open.
type Props = { icon: string; onSave: (icon: string, isQuiet: boolean) => void };
export const iconSheet = (props: Props): PagesSheet => ({ title: "Ikona strony", isTall: "card", body: <IconPicker {...props} /> });

function IconPicker({ icon: saved, onSave }: Props) {
  const { close } = usePages();
  const [icon, setIcon] = useState(saved);
  const current = parseIcon(icon);
  const [tab, setTab] = useState<Tab>(current?.kind ?? "lucide");
  const [query, setQuery] = useState("");
  const [color, setColor] = useState(current?.kind === "lucide" ? current.color : 0);
  const [recent, setRecent] = useState(NO_RECENT);
  useEffect(() => {
    void readRecent().then(setRecent);
  }, []);
  const own = useScreen("pageIcons");
  const files = useMemo<PhoneFiles>(() => Object.fromEntries((own.data ?? []).map(({ path, url }) => [path, url])), [own.data]);

  const groups: IconGroup[] = useMemo(() => (tab === "own" ? [{ title: "Twoje ikony", ids: Object.keys(files) }].filter(({ ids }) => ids.length > 0) : iconGroups(tab, query, recent[tab])), [tab, query, recent, files]);
  const lines = useMemo(() => linesOfIcons(groups), [groups]);

  const iconOf = (id: string) => (tab === "lucide" ? formatIcon({ kind: "lucide", name: id, color }) : `${tab}:${id}`);
  const pick = (id: string) => {
    if (tab !== "own") void rememberIcon(tab, id);
    close();
    onSave(iconOf(id), false);
  };
  const recolor = (next: number) => {
    setColor(next);
    if (current?.kind !== "lucide") return;
    const recolored = formatIcon({ ...current, color: next });
    setIcon(recolored);
    onSave(recolored, true);
  };

  const line = ({ item }: { item: IconLine }) =>
    "title" in item ? (
      <Txt color={colors.secondary} accessibilityRole="header" style={styles.group}>
        {item.title}
      </Txt>
    ) : (
      <View style={styles.line}>
        {item.ids.map((id) => (
          <Press key={id} accessibilityLabel={tab === "own" ? `Własna ikona ${Object.keys(files).indexOf(id) + 1}` : labelOf(tab, id)} accessibilityState={{ selected: icon === iconOf(id) }} onPress={() => pick(id)} containerStyle={styles.place} style={styles.icon}>
            <PageIcon icon={iconOf(id)} files={files} size={tab === "emoji" ? 28 : 26} />
          </Press>
        ))}
        {/* So that the last ones stand under those above */}
        {Array.from({ length: IN_ROW - item.ids.length }, (_, i) => (
          <View key={i} style={styles.place} />
        ))}
      </View>
    );

  return (
    <FlatList
      data={lines}
      renderItem={line}
      keyExtractor={({ key }) => `${tab} ${key}`}
      extraData={[color, files]}
      style={styles.list}
      contentContainerStyle={styles.body}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      initialNumToRender={16}
      ListHeaderComponent={
        <View style={styles.head}>
          <Segments
            label="Rodzaj ikony"
            options={TABS}
            value={tab}
            onChange={(next) => {
              setTab(next);
              setQuery("");
            }}
          />
          {tab !== "own" && <SearchField noIcon label="Szukaj ikony" placeholder="Szukaj, np. dom" value={query} onChange={setQuery} />}
          {tab === "lucide" && <Colors value={color} onChange={recolor} />}
          {tab === "own" && (
            <OwnPicker
              onUploaded={(path) => {
                close();
                onSave(formatIcon({ kind: "own", path }), false);
              }}
            />
          )}
        </View>
      }
      ListEmptyComponent={tab !== "own" && query.trim() ? <Txt style={styles.none}>{`Brak ikony dla „${query.trim()}”. Spróbuj innego słowa albo dodaj własną.`}</Txt> : undefined}
      ListFooterComponent={
        icon ? (
          <Button
            kind="quiet"
            isDanger
            label="Usuń ikonę"
            containerStyle={styles.remove}
            onPress={() => {
              close();
              onSave("", false);
            }}
          />
        ) : undefined
      }
    />
  );
}

const Colors = ({ value, onChange }: { value: number; onChange: (color: number) => void }) => (
  <Card accessibilityRole="radiogroup" accessibilityLabel="Kolor ikony" style={styles.colors}>
    {ICON_COLORS.map(({ color, name }, i) => (
      <Press key={color} accessibilityRole="radio" accessibilityLabel={name} accessibilityState={{ checked: value === i }} onPress={() => onChange(i)} style={styles.colorPlace}>
        <View style={[styles.color, { backgroundColor: color }, value === i && styles.chosen]} />
      </Press>
    ))}
  </Card>
);

function OwnPicker({ onUploaded }: { onUploaded: (path: string) => void }) {
  const [error, setError] = useState("");
  const [isBusy, setBusy] = useState(false);
  // Closing the sheet gives the upload up
  const isHere = useRef(true);
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
    };
  }, []);
  async function upload({ size, read }: PickedFile) {
    setError("");
    if (!isOnline()) return setError("Do tego potrzebujesz internetu.");
    if (size > MOST_BYTES) return setError("Plik ma ponad 1 MB. Wybierz mniejszy.");
    setBusy(true);
    try {
      const answer = await run("savePageIcon", toBase64(new Uint8Array(await read())));
      if (!isHere.current) return;
      if (!answer.ok || !("result" in answer)) return setError(SAVE_ERROR);
      if (answer.result.ok) onUploaded(answer.result.path);
      else setError(answer.result.message);
    } finally {
      setBusy(false);
    }
  }
  return <FilePicker height={104} Icon={ImageUp} title={isBusy ? "Wysyłam ikonę" : "Wybierz plik"} limits="PNG, JPG, WebP, SVG, do 1 MB" error={error} disabled={isBusy} onPick={upload} />;
}

function toBase64(bytes: Uint8Array): string {
  let text = "";
  // In parts, because a call takes only so many arguments
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(text);
}

const styles = StyleSheet.create({
  list: { flex: 1 },
  body: { paddingHorizontal: 16, paddingBottom: 24 },
  head: { gap: 14 },
  group: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20, paddingTop: 14, paddingHorizontal: 4, paddingBottom: 4 },
  line: { flexDirection: "row" },
  place: { flex: 1 },
  icon: { height: 48, alignItems: "center", justifyContent: "center", borderRadius: 12 },
  colors: { flexDirection: "row", justifyContent: "space-around", paddingVertical: 6, paddingHorizontal: 8 },
  colorPlace: { width: 48, height: 48, alignItems: "center", justifyContent: "center" },
  color: { width: 34, height: 34, borderRadius: 17 },
  chosen: { outlineWidth: 2.5, outlineColor: colors.text, outlineOffset: 3, outlineStyle: "solid" },
  none: { paddingTop: 14, paddingHorizontal: 4 },
  remove: { marginTop: 14 },
});
