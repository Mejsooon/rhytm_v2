import Book from "lucide-react-native/icons/book-open";
import Calendar from "lucide-react-native/icons/calendar-days";
import CircleCheck from "lucide-react-native/icons/circle-check";
import FileText from "lucide-react-native/icons/file-text";
import Folder from "lucide-react-native/icons/folder";
import LockKeyhole from "lucide-react-native/icons/lock-keyhole";
import type { LucideIcon } from "lucide-react-native";
import Plane from "lucide-react-native/icons/plane";
import Search from "lucide-react-native/icons/search";
import Utensils from "lucide-react-native/icons/utensils";
import Wallet from "lucide-react-native/icons/wallet";
import X from "lucide-react-native/icons/x";
import { useState } from "react";
import { ScrollView, StyleSheet, TextInput, View } from "react-native";

import { foldText } from "@/features/pages/table-model";
import { daysLeft, leftLabel, TRASH_EFFECTS, TRASH_MODULES, type TrashItem, type TrashModule } from "@/features/settings/trash-model";
import { plPlural } from "@/features/sport/model";

import { run } from "~/auth/session";
import { Button } from "~/components/button";
import { Card, CardList } from "~/components/card";
import { Chip } from "~/components/choices";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { useToast } from "~/components/toast";
import { useScreen } from "~/data/screens";
import { useSend } from "~/data/use-send";
import { Failed } from "~/screens/habits/provider";
import { Page } from "~/screens/settings/provider";
import { ButtonRow, Group, IconTile, SettingRow, type Tint } from "~/screens/settings/rows";
import { Confirm, useSheet } from "~/screens/settings/sheets";
import { colors, fonts, GUTTER } from "~/theme";
import { useNow } from "~/utils/use-now";

const LOOKS: Record<TrashModule, { Icon: LucideIcon; tint: Tint }> = {
  projekty: { Icon: Folder, tint: "sea" },
  nawyki: { Icon: CircleCheck, tint: "green" },
  podroze: { Icon: Plane, tint: "pink" },
  odzywianie: { Icon: Utensils, tint: "orange" },
  nauka: { Icon: Book, tint: "blue" },
  strony: { Icon: FileText, tint: "purple" },
  pieniadze: { Icon: Wallet, tint: "gold" },
  kalendarz: { Icon: Calendar, tint: "gray" },
  hasla: { Icon: LockKeyhole, tint: "green" },
};
const MODULES = Object.keys(LOOKS) as TrashModule[];

const LOST = "Nie wiadomo, czy się udało. Sprawdź, gdy wróci internet.";
// Its sheet has already closed, so a change must not get lost behind the one being saved
const WAITS = { waits: true };
const things = (count: number) => plPlural(count, "element", "elementy", "elementów");
const withInside = (count: number) => (count > 0 ? `, razem z ${count} ${count === 1 ? "wpisem" : "wpisami"} w środku` : "");
const dateOf = (iso: string, timeZone: string) => new Intl.DateTimeFormat("pl-PL", { timeZone, day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(iso));

export function TrashScreen() {
  const toast = useToast();
  const now = useNow().getTime();
  const { data, loadedAt, hasFailed, refresh } = useScreen("trash");
  const { send, undoing } = useSend(refresh, LOST);
  const { show, close, sheet } = useSheet();
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<TrashModule | null>(null);
  // Out of the trash since this copy of it came
  const [gone, setGone] = useState<{ loadedAt: number; ids: string[] }>({ loadedAt: 0, ids: [] });

  if (!data) return <Page title="Kosz">{hasFailed ? <Failed what="kosza" onRetry={() => void refresh()} /> : <Txt color={colors.secondary}>Wczytuję kosz.</Txt>}</Page>;

  const items = data.items.filter(({ id }) => gone.loadedAt !== loadedAt || !gone.ids.includes(id));
  const modules = MODULES.filter((key) => items.some(({ module }) => module === key));
  const module = picked && modules.includes(picked) ? picked : null;
  const wanted = foldText(query.trim());
  const found = items.filter((item) => (!module || item.module === module) && foldText(`${item.title} ${item.detail}`).includes(wanted));
  const inside = items.reduce((sum, item) => sum + item.inside, 0);

  const hide = (id: string) => setGone((old) => ({ loadedAt, ids: old.loadedAt === loadedAt ? [...old.ids, id] : [id] }));
  const leftOf = (item: TrashItem) => leftLabel(daysLeft(item.deletedAt, now));

  function restore(item: TrashItem) {
    close();
    void send(
      () => run("restoreFromTrash", item.kind, item.id, item.title),
      ({ canUndo, logId }) => {
        hide(item.id);
        toast(`Przywrócono: ${item.title}`, canUndo ? () => undoing(() => run("undoRestore", item.kind, item.id, logId), () => toast(`Z powrotem w koszu: ${item.title}`)) : undefined);
      },
      WAITS,
    );
  }
  function remove(item: TrashItem) {
    close();
    void send(() => run("removeForever", item.kind, item.id), () => {
      hide(item.id);
      toast(`Usunięto na zawsze: ${item.title}`);
    }, WAITS);
  }
  function empty(before: string) {
    close();
    void send(() => run("emptyTrash", before), () => {
      setQuery("");
      setPicked(null);
      toast("Kosz opróżniony");
    }, WAITS);
  }
  const askEmpty = () =>
    show({
      title: "Opróżnić kosz?",
      subtitle: `${plPlural(items.length, "element zniknie", "elementy znikną", "elementów zniknie")} na zawsze${withInside(inside)}. Tego nie da się cofnąć.`,
      body: (
        <Confirm label={`Usuń ${things(items.length)}`} word="OPRÓŻNIJ" onConfirm={() => empty(data.loadedAt)}>
          <CardList>
            {items.slice(0, 3).map((item) => (
              <Fact key={item.id} label={item.title} value={TRASH_MODULES[item.module].name} />
            ))}
            {items.length > 3 && <Fact key="more" label={`i jeszcze ${things(items.length - 3)}`} />}
          </CardList>
        </Confirm>
      ),
    });

  if (items.length === 0) {
    return (
      <Page title="Kosz">
        <Txt color={colors.secondary} style={styles.empty}>
          {"Kosz jest pusty. Usunięte rzeczy trafią tu na 30\u00a0dni."}
        </Txt>
      </Page>
    );
  }
  return (
    <>
      <Page title="Kosz" lead="Po 30 dniach rzeczy znikają na dobre.">
        <Card style={styles.search}>
          <Search size={19} color={colors.secondary} />
          <TextInput value={query} onChangeText={setQuery} accessibilityLabel="Szukaj w koszu" placeholder="Szukaj w koszu" placeholderTextColor="#75757c" autoComplete="off" autoCorrect={false} returnKeyType="search" style={styles.input} />
          {query !== "" && (
            <Press onPress={() => setQuery("")} accessibilityLabel="Wyczyść" style={styles.clear}>
              <X size={18} color={colors.secondary} />
            </Press>
          )}
        </Card>
        {modules.length > 1 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" accessibilityRole="radiogroup" accessibilityLabel="Moduł" style={styles.chips} contentContainerStyle={styles.chipsBody}>
            <Chip role="radio" isWhite label="Wszystkie" isOn={!module} onPress={() => setPicked(null)} />
            {modules.map((key) => (
              <Chip key={key} role="radio" isWhite label={TRASH_MODULES[key].name} isOn={module === key} onPress={() => setPicked(key)} />
            ))}
          </ScrollView>
        )}
        {found.length > 0 ? (
          <>
            <Group inset={66}>
              {found.map((item) => (
                <SettingRow
                  key={item.id}
                  title={item.title}
                  detail={item.detail}
                  value={leftOf(item)}
                  isUrgent={daysLeft(item.deletedAt, now) <= 3}
                  leading={<IconTile {...LOOKS[item.module]} />}
                  onPress={() => show({ title: item.title, subtitle: item.detail, body: <ItemBody item={item} left={leftOf(item)} deletedOn={dateOf(item.deletedAt, data.timeZone)} onRestore={() => restore(item)} onRemove={() => remove(item)} /> })}
                />
              ))}
            </Group>
            <Group>
              <ButtonRow isDanger label="Opróżnij kosz" onPress={askEmpty} />
            </Group>
          </>
        ) : (
          <Group>
            <SettingRow title={wanted ? `Nic nie pasuje do „${query.trim()}”.` : "Nic nie pasuje."} />
            <ButtonRow
              label="Wyczyść filtry"
              onPress={() => {
                setQuery("");
                setPicked(null);
              }}
            />
          </Group>
        )}
      </Page>
      {sheet}
    </>
  );
}

function ItemBody({ item, left, deletedOn, onRestore, onRemove }: { item: TrashItem; left: string; deletedOn: string; onRestore: () => void; onRemove: () => void }) {
  const [isSure, setSure] = useState(false);
  const effect = TRASH_EFFECTS[item.kind];
  if (isSure) {
    return (
      <>
        <Txt style={styles.question}>{`Zniknie ze wszystkich urządzeń${effect ? `, ${effect}` : withInside(item.inside)}. Tego nie da się cofnąć.`}</Txt>
        <Button isDanger label="Usuń na zawsze" onPress={onRemove} />
      </>
    );
  }
  return (
    <>
      <CardList>
        <Fact label="Moduł" value={TRASH_MODULES[item.module].name} isStrong />
        <Fact label="Usunięto" value={deletedOn} isStrong />
        <Fact label="Zniknie" value={left} isStrong />
        {item.inside > 0 && <Fact label="W środku" value={plPlural(item.inside, "wpis", "wpisy", "wpisów")} isStrong />}
      </CardList>
      <Button kind="quiet" isDanger label="Usuń na zawsze" onPress={() => setSure(true)} />
      <Button label="Przywróć" onPress={onRestore} containerStyle={styles.restore} />
    </>
  );
}

const Fact = ({ label, value, isStrong }: { label: string; value?: string; isStrong?: boolean }) => (
  <View style={styles.fact} accessible>
    <Txt style={styles.grow}>{label}</Txt>
    {value && (
      <Txt variant={isStrong ? "bodyStrong" : "secondary"} color={isStrong ? colors.text : colors.secondary} style={styles.number}>
        {value}
      </Txt>
    )}
  </View>
);

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  number: { fontVariant: ["tabular-nums"] },
  search: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 16, paddingRight: 2, marginBottom: 12 },
  input: { flex: 1, minWidth: 0, minHeight: 46, padding: 0, fontFamily: fonts.regular, fontSize: 17, color: colors.text, outlineWidth: 0 },
  clear: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  chips: { flexGrow: 0, marginHorizontal: -GUTTER, marginBottom: 14 },
  chipsBody: { gap: 8, paddingHorizontal: GUTTER },
  empty: { paddingTop: 20, paddingHorizontal: 4 },
  question: { paddingHorizontal: 4 },
  restore: { marginTop: 10 },
  fact: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 9 },
});
