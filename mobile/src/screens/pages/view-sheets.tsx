import { useRouter } from "expo-router";
import CalendarDays from "lucide-react-native/icons/calendar-days";
import Columns3 from "lucide-react-native/icons/columns-3";
import LayoutGrid from "lucide-react-native/icons/layout-grid";
import List from "lucide-react-native/icons/list";
import Table2 from "lucide-react-native/icons/table-2";
import type { LucideIcon } from "lucide-react-native";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import type { DatabaseStore } from "@/features/pages/database-engine";
import { toggleGroup } from "@/features/pages/group-model";
import { activeLayout, addView, applySettings, boardField, canGroup, changeLayout, dateField, duplicateView, type Grouping, LAYOUTS, MAX_VIEWS, neededColumn, newGrouping, removeView, renameView, VIEW_NAMES, type ViewLayout, viewHits } from "@/features/pages/page-model";
import { rowsLabel } from "@/features/pages/rows-label";
import type { PhoneFiles } from "@/features/phone/contract";

import { CardList } from "~/components/card";
import { Chip, ChipLine, RadioMark, Segments } from "~/components/choices";
import { Field } from "~/components/field";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { useToast } from "~/components/toast";
import { Toggle } from "~/components/toggle";
import { Form } from "~/screens/learn/look";
import { colors, fonts } from "~/theme";

import { isPill } from "./cell";
import { importSheet } from "./import-sheet";
import { ActionRow, Group, GroupTitle, NavRow, Note } from "./look";
import { PageIcon } from "./page-icon";
import { type PagesSheet, useDatabase, useLook, usePages } from "./provider";
import { shareCsv } from "./share-csv";
import { rowIds, treeOf } from "./tree";

export const LAYOUT_ICONS: Record<ViewLayout, LucideIcon> = { table: Table2, board: Columns3, cards: LayoutGrid, list: List, calendar: CalendarDays };
const HINTS: Record<ViewLayout, string> = {
  table: "Wszystkie kolumny obok siebie.",
  board: "Wiersze w kolumnach według statusu.",
  cards: "Duże pola, dobre do stron i zdjęć.",
  list: "Same nazwy z najważniejszą wartością.",
  calendar: "Wiersze w dniu, który mają w kolumnie z datą.",
};
const NAME_LENGTH = 40;
const currentView = ({ settings }: DatabaseStore) => settings.views.find(({ id }) => id === settings.active_view_id)!;

export const viewsSheet = (databaseId: string, pageId: string, files: PhoneFiles, onPlace: () => void): PagesSheet => ({ title: "Widoki", subtitle: "Te same dane, inny układ.", databaseId, body: <Views databaseId={databaseId} pageId={pageId} files={files} onPlace={onPlace} /> });
const newViewSheet = (databaseId: string): PagesSheet => ({ title: "Nowy widok", databaseId, isTall: "fit", body: <NewView databaseId={databaseId} /> });
export const settingsSheet = (databaseId: string, pageId: string, onPlace: () => void): PagesSheet => ({ title: (store) => `Widok: ${currentView(store).name}`, databaseId, body: <Settings databaseId={databaseId} pageId={pageId} onPlace={onPlace} /> });
const groupsSheet = (databaseId: string): PagesSheet => ({ title: "Grupy", databaseId, body: <Groups databaseId={databaseId} /> });
const groupSheet = (databaseId: string, groupKey: string, label: string): PagesSheet => ({ title: label, databaseId, body: <OneGroup databaseId={databaseId} groupKey={groupKey} /> });

function Views({ databaseId, pageId, files, onPlace }: { databaseId: string; pageId: string; files: PhoneFiles; onPlace: () => void }) {
  const { open, close } = usePages();
  const store = useDatabase(databaseId);
  if (!store) return null;
  const { settings, fields, rows, today } = store;
  return (
    <>
      <CardList inset={52}>
        {settings.views.map((view) => {
          const Icon = LAYOUT_ICONS[view.layout];
          const layout = VIEW_NAMES[view.layout];
          const count = `${rowsLabel(viewHits(view.filters, fields, rows, today))}${view.filters.length ? " po filtrze" : ""}`;
          const isOn = view.id === settings.active_view_id;
          return (
            <Press
              key={view.id}
              accessibilityRole="radio"
              accessibilityState={{ checked: isOn }}
              onPress={() => {
                if (!isOn) store.setSettings({ active_view_id: view.id });
                close();
              }}
              style={styles.view}
            >
              <PageIcon icon={view.icon} files={files} size={20} empty={<Icon size={20} color={colors.text} />} />
              <View style={styles.grow}>
                <Txt style={styles.medium}>{view.name}</Txt>
                <Txt variant="secondary" color={colors.secondary}>
                  {view.name === layout ? count : `${layout.toLowerCase()}, ${count}`}
                </Txt>
              </View>
              <RadioMark isOn={isOn} />
            </Press>
          );
        })}
      </CardList>
      <CardList>
        {settings.views.length < MAX_VIEWS && <ActionRow key="new" label="Nowy widok" onPress={() => open(newViewSheet(databaseId))} />}
        <ActionRow key="settings" label="Ustawienia tego widoku" onPress={() => open(settingsSheet(databaseId, pageId, onPlace))} />
      </CardList>
    </>
  );
}

const Tiles = ({ value, onChange }: { value: ViewLayout; onChange: (layout: ViewLayout) => void }) => (
  <View accessibilityRole="radiogroup" accessibilityLabel="Układ" style={styles.tiles}>
    {LAYOUTS.map((layout) => {
      const Icon = LAYOUT_ICONS[layout];
      const isOn = layout === value;
      return (
        <Press key={layout} accessibilityRole="radio" accessibilityState={{ checked: isOn }} onPress={() => onChange(layout)} containerStyle={styles.grow} style={[styles.tile, isOn && styles.tileOn]}>
          <Icon size={20} color={isOn ? "#ffffff" : colors.text} />
          <Txt color={isOn ? "#ffffff" : colors.text} numberOfLines={1} maxFontSizeMultiplier={1.1} style={styles.tileText}>
            {VIEW_NAMES[layout]}
          </Txt>
        </Press>
      );
    })}
  </View>
);

// A layout can need a column that is not there yet
function addNeeded(store: DatabaseStore, layout: ViewLayout): boolean {
  const column = neededColumn(layout, store.fields);
  if (column) void store.addField(column, `Dodano kolumnę „${column.name}”, bo ten widok jej potrzebuje`);
  return column !== null;
}

function NewView({ databaseId }: { databaseId: string }) {
  const { close } = usePages();
  const toast = useToast();
  const store = useDatabase(databaseId)!;
  const [layout, setLayout] = useState<ViewLayout>("table");
  const [name, setName] = useState("");
  return (
    <Form
      problem=""
      label="Dodaj widok"
      onSave={() => {
        const added = applySettings(store.settings, addView(store.settings, layout));
        const patch = { views: added.views, active_view_id: added.active_view_id };
        const views = name.trim() ? renameView(added, added.active_view_id, name).views! : patch.views;
        store.setSettings({ ...patch, views });
        close();
        if (!addNeeded(store, layout)) toast(`Nowy widok: ${views.at(-1)!.name}`);
      }}
    >
      <Tiles value={layout} onChange={setLayout} />
      <Note>{HINTS[layout]}</Note>
      <Field label="Nazwa widoku" placeholder={VIEW_NAMES[layout]} maxLength={NAME_LENGTH} value={name} onChange={setName} />
    </Form>
  );
}

function Settings({ databaseId, pageId, onPlace }: { databaseId: string; pageId: string; onPlace: () => void }) {
  const router = useRouter();
  const { open, close } = usePages();
  const toast = useToast();
  const [look, change] = useLook(databaseId);
  const store = useDatabase(databaseId);
  const [name, setName] = useState<string | null>(null);
  if (!store) return null;
  const { settings, fields } = store;
  const view = currentView(store);
  const layout = activeLayout(settings, fields);
  const grouping = fields.some(({ id }) => id === settings.grouping?.field_id) ? settings.grouping : null;
  const isLined = layout === "table" || layout === "list";
  // Rows are selected in lines, so another view may have to open
  const lined = isLined ? view : settings.views.find((one) => one.layout === "table" || one.layout === "list");
  const pills = fields.filter(isPill);
  const dates = fields.filter(({ type }) => type === "date");
  const board = boardField(fields, settings);
  const date = dateField(fields, settings);
  const groupable = fields.filter(canGroup);

  return (
    <>
      <Field
        label="Nazwa widoku"
        maxLength={NAME_LENGTH}
        value={name ?? view.name}
        onChange={(text) => {
          setName(text);
          store.setSettings(renameView(settings, view.id, text));
        }}
        onBlur={() => setName(null)}
      />
      <Tiles
        value={layout}
        onChange={(next) => {
          if (next === layout) return;
          setName(null);
          store.setSettings(changeLayout(settings, next));
          addNeeded(store, next);
        }}
      />
      {layout === "calendar" && dates.length > 1 && (
        <>
          <GroupTitle>Kolumna z datą</GroupTitle>
          <ChipLine label="Kolumna z datą">
            {dates.map(({ id, name: label }) => (
              <Chip key={id} isWhite role="radio" label={label} isOn={id === date?.id} onPress={() => store.setSettings({ date_field: id })} />
            ))}
          </ChipLine>
        </>
      )}
      {(isLined || (layout === "board" && pills.length > 1)) && (
        <>
          <GroupTitle>Grupuj według</GroupTitle>
          <ChipLine label="Grupuj według" first={isLined ? groupable.findIndex(({ id }) => id === grouping?.field_id) + 1 : 0}>
            {isLined && <Chip isWhite role="radio" label="Bez grup" isOn={!grouping} onPress={() => store.setSettings({ grouping: null })} />}
            {(isLined ? groupable : pills).map(({ id, name: label }) => (
              <Chip
                key={id}
                isWhite
                role="radio"
                label={label}
                isOn={id === (isLined ? grouping?.field_id : board?.id)}
                onPress={() => {
                  if (!isLined) store.setSettings({ group_by: id });
                  else if (id !== grouping?.field_id) store.setSettings({ grouping: newGrouping(id, grouping) });
                }}
              />
            ))}
          </ChipLine>
        </>
      )}
      <CardList>
        {isLined && grouping && <NavRow key="groups" label="Grupy" value="kolejność i ukrywanie" onPress={() => open(groupsSheet(databaseId))} />}
        <Toggle key="title" inCard label="Pokaż tytuł bazy" isOn={!settings.hide_title} onChange={(isOn) => store.setSettings({ hide_title: !isOn })} />
      </CardList>
      {fields.length > 1 && (
        <Group title="Widoczne kolumny">
          {fields
            .filter(({ isTitle }) => !isTitle)
            .map(({ id, name: label }) => (
              <Toggle key={id} inCard label={label} isOn={!settings.hidden_field_ids.includes(id)} onChange={(isOn) => store.setSettings({ hidden_field_ids: isOn ? settings.hidden_field_ids.filter((one) => one !== id) : [...settings.hidden_field_ids, id] })} />
            ))}
        </Group>
      )}
      <Group title="Baza danych">
        <NavRow key="columns" label="Kolumny" value={String(fields.length)} onPress={() => {
            close();
            router.push({ pathname: "/moduly/strony/[page]/columns/[database]", params: { page: pageId, database: databaseId } });
          }}
        />
        {lined && store.rows.length > 0 && (
          <ActionRow
            key="pick"
            label="Zaznacz kilka wierszy"
            onPress={() => {
              if (lined.id !== settings.active_view_id) store.setSettings({ active_view_id: lined.id });
              change({ picked: new Set() });
              close();
            }}
          />
        )}
        <ActionRow key="import" label="Importuj z CSV" onPress={() => open(importSheet(databaseId))} />
        <ActionRow
          key="export"
          label="Eksportuj CSV"
          onPress={async () => {
            // What the search and the filters leave
            const { tree } = treeOf(store, look);
            if (!(await shareCsv(store, tree.narrowed ? rowIds(tree.nodes) : null))) toast("Nie udało się zapisać pliku.");
          }}
        />
        <NavRow key="place" label="Miejsce na stronie" value="kopia, kolejność, usunięcie" onPress={onPlace} />
      </Group>
      <CardList>
        {settings.views.length < MAX_VIEWS && (
          <ActionRow
            key="copy"
            label="Duplikuj widok"
            onPress={() => {
              const patch = duplicateView(settings, view.id);
              store.setSettings(patch);
              close();
              toast(`Nowy widok: ${patch.views!.find(({ id }) => id === patch.active_view_id)!.name}`);
            }}
          />
        )}
        {settings.views.length > 1 && (
          <ActionRow
            key="delete"
            isDanger
            label="Usuń widok"
            onPress={() => {
              store.setSettings(removeView(settings, view.id), `Usunięto widok: ${view.name}`);
              close();
            }}
          />
        )}
      </CardList>
    </>
  );
}

// Groups as the open view has them, without the search
function useGroups(databaseId: string) {
  const store = useDatabase(databaseId);
  const grouping = store?.settings.grouping;
  const grouped = store && treeOf(store, { query: null, expanded: new Set() }).grouped;
  if (!store || !grouping || !grouped) return null;
  return { grouping, grouped, set: (patch: Partial<Grouping>) => store.setSettings({ grouping: { ...grouping, ...patch } }) };
}

function Groups({ databaseId }: { databaseId: string }) {
  const { open } = usePages();
  const groups = useGroups(databaseId);
  if (!groups) return null;
  const { grouping, grouped, set } = groups;
  const isPills = isPill(grouped.field);
  return (
    <>
      <CardList>
        <Toggle key="empty" inCard label="Ukryj puste" isOn={grouping.hide_empty} onChange={(hide_empty) => set({ hide_empty })} />
      </CardList>
      <GroupTitle>Kolejność</GroupTitle>
      <Segments
        label="Kolejność"
        options={[
          { value: "asc", label: isPills ? "Jak w kolumnie" : "Rosnąco" },
          { value: "desc", label: isPills ? "Odwrotnie" : "Malejąco" },
          // An order set by hand is neither
        ]}
        value={(grouping.order.length ? "" : grouping.dir) as "asc" | "desc"}
        onChange={(dir) => set({ dir, order: [] })}
      />
      <Group title="Grupy">
        {grouped.groups.map(({ key, label, nodes }) => (
          <NavRow key={`group ${key}`} label={label} value={grouping.hidden.includes(key) ? "ukryta" : String(nodes.length)} onPress={() => open(groupSheet(databaseId, key, label))} />
        ))}
        <ActionRow key="all" label={grouping.hidden.length ? "Pokaż wszystkie" : "Ukryj wszystkie"} onPress={() => set({ hidden: grouping.hidden.length ? [] : grouped.groups.map(({ key }) => key) })} />
      </Group>
    </>
  );
}

function OneGroup({ databaseId, groupKey }: { databaseId: string; groupKey: string }) {
  const { open } = usePages();
  const groups = useGroups(databaseId);
  if (!groups) return null;
  const { grouping, grouped, set } = groups;
  const keys = grouped.groups.map(({ key }) => key);
  const at = keys.indexOf(groupKey);
  const group = grouped.groups[at];
  if (!group) return null;
  const move = (by: number) => () => set({ order: keys.toSpliced(at, 1).toSpliced(at + by, 0, groupKey) });
  return (
    <CardList>
      <Toggle key="shown" inCard label="Widoczna" isOn={group.shown} onChange={() => set(toggleGroup(grouping, grouped.groups, groupKey))} />
      {groupKey !== "" && at > 0 && <ActionRow key="up" label="Przenieś wyżej" onPress={move(-1)} />}
      {/* The one without a value stays last */}
      {groupKey !== "" && !!keys[at + 1] && <ActionRow key="down" label="Przenieś niżej" onPress={move(1)} />}
      <ActionRow key="all" label="Wszystkie grupy" onPress={() => open(groupsSheet(databaseId))} />
    </CardList>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  medium: { fontFamily: fonts.medium },
  view: { minHeight: 60, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
  tiles: { flexDirection: "row", gap: 6 },
  tile: { height: 74, borderRadius: 18, alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: "#ffffff", boxShadow: "0 0 0 0.5px rgba(24,24,27,0.08)" },
  tileOn: { backgroundColor: colors.text },
  tileText: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18 },
});
