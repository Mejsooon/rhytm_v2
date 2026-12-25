import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { TOO_MANY_ROWS } from "@/features/pages/messages";
import { cellValue, type CellValue, childrenOf, dateField, editText, isRowSelected, linkHref, MAX_OPTIONS, newRowValues, type PageField, parseCell, rowTitle, topRows, valuesFromFilters } from "@/features/pages/page-model";
import { keyTarget, type MoveContext, planMove } from "@/features/pages/row-move";
import type { DatabaseStore } from "@/features/pages/database-engine";
import { rowsLabel } from "@/features/pages/rows-label";

import { Button } from "~/components/button";
import { CardList } from "~/components/card";
import { Chip, Chips, RadioMark } from "~/components/choices";
import { Field } from "~/components/field";
import { Press } from "~/components/press";
import { useToast } from "~/components/toast";
import { Form, TextArea } from "~/screens/learn/look";

import { isPill, optionOf, Pill } from "./cell";
import { DayField } from "./day-field";
import { ActionRow, GroupTitle } from "./look";
import { type Look, type PagesSheet, useDatabase, useLook, useOpenLink, usePages } from "./provider";
import { shareCsv } from "./share-csv";
import { treeOf } from "./tree";

type NewRow = { name?: string; values?: Record<string, CellValue>; parent?: { id: string; title: string } };
export const newRowSheet = (databaseId: string, row: NewRow): PagesSheet => ({
  title: row.parent ? "Nowy podwiersz" : "Nowy wiersz",
  subtitle: row.parent ? `W: ${row.parent.title}` : "Resztę uzupełnisz po otwarciu wiersza.",
  databaseId,
  isTall: "fit",
  body: <NewRowForm databaseId={databaseId} row={row} />,
});
// One field of a row
export const valueSheet = (databaseId: string, rowId: string, field: PageField, title: string): PagesSheet => ({ title: field.name, subtitle: title, databaseId, isTall: isPill(field) ? undefined : "fit", body: <Value databaseId={databaseId} rowId={rowId} fieldId={field.id} /> });
export const rowSheet = (databaseId: string, rowId: string, title: string, onGone: () => void): PagesSheet => ({ title, databaseId, body: <RowOptions databaseId={databaseId} rowId={rowId} onGone={onGone} /> });
const parentSheet = (databaseId: string, rowId: string): PagesSheet => ({ title: "Wybierz wiersz nadrzędny", databaseId, body: <Parents databaseId={databaseId} rowId={rowId} /> });
export const pickedSheet = (databaseId: string, count: number): PagesSheet => ({ title: `Zaznaczone: ${count}`, databaseId, body: <PickedOptions databaseId={databaseId} /> });
export const statusSheet = (databaseId: string, count: number): PagesSheet => ({ title: "Zmień status", subtitle: rowsLabel(count), databaseId, body: <PickedStatus databaseId={databaseId} /> });

function NewRowForm({ databaseId, row: first }: { databaseId: string; row: NewRow }) {
  const { open, close } = usePages();
  const toast = useToast();
  const [{ expanded }, change] = useLook(databaseId);
  const store = useDatabase(databaseId)!;
  const { fields, settings, today } = store;
  const { parent } = first;
  const [name, setName] = useState(first.name ?? "");
  const [values, setValues] = useState<Record<string, CellValue>>(() => ({ ...newRowValues(fields, today), ...(!parent && valuesFromFilters(settings.filters, fields)), ...first.values }));
  const date = dateField(fields, settings);
  const set = (id: string, value: CellValue) => setValues({ ...values, [id]: value });

  return (
    <Form
      problem=""
      label="Dodaj wiersz"
      onSave={() => {
        const { saved } = store.addRow({ name: name.trim(), parentId: parent?.id ?? null, values });
        if (parent) change({ expanded: new Set([...expanded, parent.id]) });
        close();
        // What was typed comes back when it could not be saved
        void saved.then((isSaved) => (isSaved ? toast(name.trim() ? `Dodano: ${name.trim()}` : "Dodano wiersz bez nazwy") : open(newRowSheet(databaseId, { name, values, parent }))));
      }}
    >
      <Field label="Nazwa" placeholder="Nazwa" autoFocus maxLength={2000} value={name} onChange={setName} />
      {fields
        .filter(isPill)
        .slice(0, 2)
        .map((field) => (
          <View key={field.id} style={styles.group}>
            <GroupTitle>{field.name}</GroupTitle>
            <Chips label={field.name}>
              {(field.config.options ?? []).map(({ id, label }) => (
                <Chip key={id} isWhite role="radio" label={label} isOn={values[field.id] === id} onPress={() => set(field.id, values[field.id] === id ? null : id)} />
              ))}
            </Chips>
          </View>
        ))}
      {date && <DayField label={date.name} value={String(values[date.id] ?? "")} today={today} onChange={(day) => set(date.id, day)} />}
    </Form>
  );
}

type OfRow = { databaseId: string; rowId: string };
function Value({ databaseId, rowId, fieldId }: OfRow & { fieldId: string }) {
  const { close } = usePages();
  const store = useDatabase(databaseId);
  const openLink = useOpenLink();
  const field = store?.fields.find(({ id }) => id === fieldId);
  const row = store?.rows.find(({ id }) => id === rowId);
  const [text, setText] = useState(() => (field && row && !isPill(field) ? (field.type === "date" ? String(row.values[field.id] ?? "") : editText(cellValue(row, field, store!.rows), field)) : ""));
  const [option, setOption] = useState("");
  const [isLong] = useState(text.includes("\n"));
  if (!store || !field || !row) return null;
  const save = (value: CellValue) => {
    void store.setCell(rowId, fieldId, value);
    close();
  };
  const clear = (field.type === "date" || isPill(field)) && (row.values[field.id] ?? "") !== "" && <Button kind="quiet" label="Wyczyść" onPress={() => save(null)} />;

  if (isPill(field)) {
    const options = field.config.options ?? [];
    const label = option.trim();
    const isTaken = options.some((one) => one.label.trim().toLowerCase() === label.toLowerCase());
    return (
      <>
        <CardList>
          {options.map((one) => (
            <Press key={one.id} accessibilityRole="radio" accessibilityLabel={one.label} accessibilityState={{ checked: row.values[fieldId] === one.id }} onPress={() => save(one.id)} style={styles.option}>
              <View style={styles.grow}>
                <Pill label={one.label} option={one} />
              </View>
              <RadioMark isOn={row.values[fieldId] === one.id} />
            </Press>
          ))}
        </CardList>
        {options.length < MAX_OPTIONS && <Field label="Nowa opcja" placeholder="Nowa opcja" maxLength={60} value={option} onChange={setOption} />}
        {label !== "" && (
          <Button
            label={isTaken ? "Taka opcja już jest" : "Dodaj"}
            disabled={isTaken}
            onPress={() => {
              void store.createOption(fieldId, label, [rowId]);
              close();
            }}
          />
        )}
        {clear}
      </>
    );
  }
  const parsed = field.type === "date" ? ({ ok: true, value: text || null } as const) : parseCell(field, text);
  const href = field.type === "url" && linkHref(text);
  return (
    <Form problem={parsed.ok ? "" : field.type === "number" ? "Wpisz samą liczbę" : parsed.message} label="Zapisz" onSave={() => parsed.ok && save(parsed.value)}>
      {field.type === "date" ? (
        <DayField isOpen label={field.name} value={text} today={store.today} onChange={setText} />
      ) : isLong ? (
        <TextArea label={field.name} placeholder="" rows={5} value={text} onChange={setText} />
      ) : (
        <Field autoFocus label={field.name} placeholder={field.type === "url" ? "np. example.com" : ""} value={text} onChange={setText} canClear keyboardType={field.type === "number" ? "numbers-and-punctuation" : field.type === "url" ? "url" : "default"} autoCapitalize={field.type === "url" ? "none" : "sentences"} autoCorrect={field.type !== "url"} />
      )}
      {href && <Button kind="quiet" label="Otwórz link" onPress={() => openLink(text)} />}
      {clear}
    </Form>
  );
}

// Moving works among the rows the open view shows
const contextOf = (store: DatabaseStore, look: Look): MoveContext => {
  const { visible, grouped } = treeOf(store, look);
  return { fields: store.fields, rows: store.rows, sort: store.settings.sort, nodes: visible.nodes, grouped };
};

function RowOptions({ databaseId, rowId, onGone }: OfRow & { onGone: () => void }) {
  const { open, close } = usePages();
  const [look] = useLook(databaseId);
  const store = useDatabase(databaseId);
  const row = store?.rows.find(({ id }) => id === rowId);
  if (!store || !row) return null;
  const context = contextOf(store, look);
  const isShown = context.nodes.some((node) => node.row.id === rowId || node.children.some(({ id }) => id === rowId));
  const moveOf = (key: string) => {
    const target = isShown ? keyTarget(key, row, [rowId], context) : null;
    return target && planMove([rowId], target, context);
  };
  const up = moveOf("ArrowUp");
  const down = moveOf("ArrowDown");
  const out = moveOf("ArrowLeft");
  const hasParents = childrenOf(rowId, store.rows).length === 0 && topRows(store.rows).some(({ id }) => id !== rowId && id !== row.parentId);
  return (
    <>
      {(up || down || out || hasParents) && (
        <CardList>
          {up && <ActionRow key="up" label="Przenieś wyżej" onPress={() => void store.moveRows(up)} />}
          {down && <ActionRow key="down" label="Przenieś niżej" onPress={() => void store.moveRows(down)} />}
          {out && (
            <ActionRow
              key="out"
              label="Zmień w zwykły wiersz"
              onPress={() => {
                void store.moveRows(out);
                close();
              }}
            />
          )}
          {hasParents && <ActionRow key="into" label={row.parentId ? "Przenieś do innego wiersza" : "Zmień w podwiersz"} onPress={() => open(parentSheet(databaseId, rowId))} />}
        </CardList>
      )}
      <CardList>
        <ActionRow
          key="copy"
          label="Duplikuj"
          onPress={() => {
            void store.duplicate([rowId]);
            close();
          }}
        />
        <ActionRow
          key="delete"
          isDanger
          label="Przenieś do Kosza"
          onPress={() => {
            void store.deleteRows([rowId]);
            close();
            onGone();
          }}
        />
      </CardList>
    </>
  );
}

function Parents({ databaseId, rowId }: OfRow) {
  const { close } = usePages();
  const [look, change] = useLook(databaseId);
  const store = useDatabase(databaseId);
  const row = store?.rows.find(({ id }) => id === rowId);
  if (!store || !row) return null;
  return (
    <CardList>
      {topRows(store.rows)
        .filter(({ id }) => id !== rowId && id !== row.parentId)
        .map((parent) => (
          <ActionRow
            key={parent.id}
            label={rowTitle(parent, store.fields)}
            onPress={() => {
              const move = planMove([rowId], { parentId: parent.id, ref: parent.id, at: "last" }, contextOf(store, look));
              if (move) void store.moveRows(move);
              change({ expanded: new Set([...look.expanded, parent.id]) });
              close();
            }}
          />
        ))}
    </CardList>
  );
}

const pickedIds = ({ rows }: DatabaseStore, { picked }: Look) => (picked ? rows.filter((row) => isRowSelected(row, picked)).map(({ id }) => id) : []);
export function usePicked(databaseId: string) {
  const [look, change] = useLook(databaseId);
  const store = useDatabase(databaseId);
  const toast = useToast();
  const ids = store ? pickedIds(store, look) : [];
  // The selection stays, so that it can be made smaller
  const withinLimit = (act: () => void) => () => (ids.length > 500 ? toast(TOO_MANY_ROWS) : act());
  return { store, ids, withinLimit, end: () => change({ picked: null }) };
}

function PickedOptions({ databaseId }: { databaseId: string }) {
  const { close } = usePages();
  const toast = useToast();
  const { store, ids, withinLimit, end } = usePicked(databaseId);
  return (
    <CardList>
      <ActionRow
        key="copy"
        label="Duplikuj"
        onPress={withinLimit(() => {
          void store?.duplicate(ids);
          end();
          close();
        })}
      />
      <ActionRow
        key="export"
        label="Eksportuj zaznaczone"
        onPress={withinLimit(async () => {
          if (store && !(await shareCsv(store, ids))) toast("Nie udało się zapisać pliku.");
        })}
      />
    </CardList>
  );
}

function PickedStatus({ databaseId }: { databaseId: string }) {
  const { close } = usePages();
  const { store, ids, withinLimit } = usePicked(databaseId);
  const field = store?.fields.find(({ type }) => type === "status");
  if (!store || !field) return null;
  return (
    <CardList>
      {(field.config.options ?? []).map((option) => (
        <Press
          key={option.id}
          accessibilityLabel={option.label}
          onPress={withinLimit(() => {
            void store.setCells(ids, field.id, option.id, `${field.name} „${option.label}” · ${rowsLabel(ids.length)}`);
            close();
          })}
          style={styles.option}
        >
          <Pill label={option.label} option={optionOf(field, option.id)} />
        </Press>
      ))}
    </CardList>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0, flexDirection: "row" },
  group: { gap: 14 },
  option: { minHeight: 54, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
});
