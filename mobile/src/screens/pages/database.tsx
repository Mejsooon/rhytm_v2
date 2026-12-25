import ChevronDown from "lucide-react-native/icons/chevron-down";
import Ellipsis from "lucide-react-native/icons/ellipsis";
import ListFilter from "lucide-react-native/icons/list-filter";
import Plus from "lucide-react-native/icons/plus";
import Search from "lucide-react-native/icons/search";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";

import type { DatabaseStore } from "@/features/pages/database-engine";
import { type CellValue, dateField, toggleRow } from "@/features/pages/page-model";

import { Button } from "~/components/button";
import { Press } from "~/components/press";
import { SearchField } from "~/components/search-field";
import { Txt } from "~/components/text";
import { colors, fonts } from "~/theme";
import { useSaveOnLeaving } from "~/utils/use-save-on-leaving";

import { BoardView } from "./board";
import { CalendarView } from "./calendar";
import { CardsView } from "./cards";
import { filterSheet } from "./filter-sheets";
import { ListView } from "./list";
import { TextCard } from "./look";
import { PageIcon } from "./page-icon";
import { useContent, useDatabase, useLook, usePages } from "./provider";
import { newRowSheet } from "./row-sheets";
import { TableView } from "./table";
import { type DatabaseTree, useTree } from "./tree";
import { LAYOUT_ICONS, settingsSheet, viewsSheet } from "./view-sheets";

export type ViewProps = { store: DatabaseStore; view: DatabaseTree; onOpen: (rowId: string) => void; onAdd: (values?: Record<string, CellValue>) => void };

export function DatabaseBlock({ id }: { id: string }) {
  const store = useDatabase(id);
  if (!store) {
    return (
      <Txt color={colors.secondary} style={styles.missing}>
        Tej bazy danych nie ma albo jest w Koszu.
      </Txt>
    );
  }
  return <Database key={id} store={store} />;
}

function Database({ store }: { store: DatabaseStore }) {
  const router = useRouter();
  const { open } = usePages();
  const { pageId, rowId: owner, files, edit } = useContent();
  const [look, change] = useLook(store.id);
  const view = useTree(store, look);
  const { layout, tree, grouped } = view;
  const { settings, rows } = store;
  const current = settings.views.find(({ id }) => id === settings.active_view_id)!;
  const conditions = settings.filters.length + (settings.sort.length > 0 ? 1 : 0);
  const Icon = LAYOUT_ICONS[layout];

  // Another screen has its own bottom bar
  useFocusEffect(useCallback(() => () => change({ picked: null }), [change]));

  const openRow = (rowId: string) => {
    if (look.picked) return change({ picked: toggleRow(rows.find(({ id }) => id === rowId)!, look.picked, rows) });
    router.push({ pathname: "/moduly/strony/[page]/[row]", params: { page: pageId, row: rowId, ...(owner && { owner }) } });
  };
  const day = layout === "calendar" ? dateField(store.fields, settings) : undefined;
  const add = (values?: Record<string, CellValue>) => open(newRowSheet(store.id, { values: { ...(day && look.day && { [day.id]: look.day }), ...values } }));
  const place = () => edit?.options(({ type, props }) => type === "database" && props?.ref === store.id);
  const props: ViewProps = { store, view, onOpen: openRow, onAdd: add };
  const areHidden = grouped !== null && tree.nodes.length > 0 && !grouped.groups.some(({ shown }) => shown);

  return (
    <View accessibilityLabel={`Baza danych: ${store.title || "bez nazwy"}`} style={styles.box}>
      {!settings.hide_title && <Title store={store} />}
      <View style={styles.tools}>
        <View style={styles.grow}>
          <Press accessibilityLabel={`Widok: ${current.name}`} accessibilityHint="Otwiera listę widoków" onPress={() => open(viewsSheet(store.id, pageId, files, place))} containerStyle={styles.pillPlace} style={styles.pill}>
            <PageIcon icon={current.icon} files={files} size={18} empty={<Icon size={18} color={colors.text} />} />
            <Txt variant="bodyStrong" numberOfLines={1} style={styles.shrink}>
              {current.name}
            </Txt>
            <ChevronDown size={16} color={colors.text} strokeWidth={2.25} />
          </Press>
        </View>
        <Press accessibilityLabel="Szukaj w tej bazie" accessibilityState={{ expanded: look.query !== null }} onPress={() => change({ query: look.query === null ? "" : null })} style={[styles.tool, look.query !== null && styles.toolOn]}>
          <Search size={20} color={colors.text} />
        </Press>
        <Press accessibilityLabel={conditions ? `Filtr i sortowanie, włączone: ${conditions}` : "Filtr i sortowanie"} onPress={() => open(filterSheet(store.id))} style={styles.tool}>
          <ListFilter size={20} color={colors.text} />
          {conditions > 0 && (
            <View style={styles.badge}>
              <Txt color="#ffffff" maxFontSizeMultiplier={1} style={styles.badgeText}>
                {conditions}
              </Txt>
            </View>
          )}
        </Press>
        <Press accessibilityLabel="Ustawienia widoku" onPress={() => open(settingsSheet(store.id, pageId, place))} style={styles.tool}>
          <Ellipsis size={20} color={colors.text} />
        </Press>
        <Press accessibilityLabel="Nowy wiersz" onPress={() => add()} style={[styles.tool, styles.add]}>
          <Plus size={20} color="#ffffff" />
        </Press>
      </View>
      {look.query !== null && <SearchField label="Szukaj w tej bazie" placeholder="Szukaj w tej bazie" value={look.query} onChange={(query) => change({ query })} style={styles.search} />}

      {layout === "calendar" ? (
        <CalendarView {...props} />
      ) : rows.length === 0 ? (
        <TextCard title="Nie ma jeszcze wierszy">
          <Txt color={colors.secondary} style={styles.lead}>
            Wiersz może być filmem, zakupem albo linkiem.
          </Txt>
          <Button label="Dodaj wiersz" onPress={() => add()} />
        </TextCard>
      ) : tree.nodes.length === 0 ? (
        <TextCard title="Żaden wiersz nie pasuje.">
          <Press
            onPress={() => {
              change({ query: null });
              store.setSettings({ filters: [] });
            }}
            style={styles.clear}
          >
            <Txt color={colors.link} style={styles.medium}>
              Wyczyść szukanie i filtry
            </Txt>
          </Press>
        </TextCard>
      ) : layout === "board" ? (
        <BoardView {...props} />
      ) : layout === "cards" ? (
        <CardsView {...props} />
      ) : areHidden ? null : layout === "list" ? (
        <ListView {...props} />
      ) : (
        <TableView {...props} />
      )}
      {layout !== "calendar" && tree.nodes.length > 0 && (tree.narrowed || areHidden) && (
        <Txt variant="secondary" color={colors.secondary} style={styles.foot}>
          {areHidden ? "Wszystkie grupy są ukryte." : `Pasuje ${tree.nodes.length} z ${tree.total}`}
        </Txt>
      )}
    </View>
  );
}

function Title({ store }: { store: DatabaseStore }) {
  const [draft, setDraft] = useState<string | null>(null);
  const save = () => {
    setDraft(null);
    if (draft !== null && draft.trim() !== store.title) void store.setDatabase({ title: draft.trim() });
  };
  useSaveOnLeaving(save);
  return <TextInput accessibilityLabel="Nazwa bazy danych" placeholder="Nazwa bazy danych" placeholderTextColor={colors.chevron} maxLength={200} returnKeyType="done" value={draft ?? store.title} onChangeText={setDraft} onEndEditing={save} style={styles.title} />;
}

// How many lines are drawn at first and added by the button under them
export const PART = 100;
export const ShowMore = ({ left, onPress }: { left: number; onPress: () => void }) =>
  left > 0 && <Button kind="quiet" isGray label={`Pokaż kolejne ${Math.min(left, PART)}`} containerStyle={styles.more} onPress={onPress} />;

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  medium: { fontFamily: fonts.medium },
  missing: { paddingVertical: 12, paddingHorizontal: 4 },
  box: { marginTop: 10, marginBottom: 16 },
  title: { height: 44, marginBottom: 8, paddingHorizontal: 4, paddingVertical: 0, fontFamily: fonts.bold, fontSize: 21, letterSpacing: -0.38, color: colors.text, outlineWidth: 0 },
  tools: { flexDirection: "row", alignItems: "center", gap: 3, paddingBottom: 12 },
  pillPlace: { alignSelf: "flex-start", maxWidth: "100%" },
  pill: { height: 44, borderRadius: 22, paddingHorizontal: 13, flexDirection: "row", alignItems: "center", gap: 7, backgroundColor: "#ffffff", boxShadow: "0 0 0 0.5px rgba(24,24,27,0.1)" },
  tool: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  toolOn: { backgroundColor: "#e4e4e2" },
  add: { backgroundColor: colors.text },
  badge: { position: "absolute", top: 2, right: 0, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, alignItems: "center", justifyContent: "center", backgroundColor: colors.greenDark },
  badgeText: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 16 },
  search: { marginBottom: 12 },
  lead: { paddingTop: 2, paddingBottom: 14 },
  clear: { height: 44, justifyContent: "center", marginBottom: -8 },
  foot: { paddingTop: 8, paddingHorizontal: 16 },
  more: { marginTop: 12 },
});
