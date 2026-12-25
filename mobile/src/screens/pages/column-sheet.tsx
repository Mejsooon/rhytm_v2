import X from "lucide-react-native/icons/x";
import { useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";

import type { DatabaseStore } from "@/features/pages/database-engine";
import {
  changeWarning,
  COLUMN_TYPES,
  type ColumnDraft,
  draftChanged,
  draftOf,
  draftWithFormat,
  draftWithType,
  emptyDraft,
  NUMBER_COLORS,
  NUMBER_FORMAT_META,
  type NumberFormat,
  type PageField,
  planColumnChange,
  visibleFields,
  withNewOption,
} from "@/features/pages/page-model";

import { Card, CardList } from "~/components/card";
import { Chip, ChipLine, Segments } from "~/components/choices";
import { Field } from "~/components/field";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { Toggle } from "~/components/toggle";
import { Form } from "~/screens/learn/look";
import { colors, fonts } from "~/theme";

import { cleanDraft, columnProblem, hasOptions, typeHint } from "./column-model";
import { ActionRow, GroupTitle, Note } from "./look";
import { type PagesSheet, useDatabase, usePages } from "./provider";

const FORMATS = Object.entries(NUMBER_FORMAT_META) as [NumberFormat, { label: string }][];
const SHOW_AS = [
  { value: "num", label: "Liczba" },
  { value: "bar", label: "Pasek" },
  { value: "ring", label: "Pierścień" },
] as const;
const SUMS = [
  { value: "none", label: "Nic" },
  { value: "sum", label: "Suma" },
  { value: "avg", label: "Średnia" },
] as const;

// null: a new one
export const columnSheet = (databaseId: string, field: PageField | null): PagesSheet => ({
  title: field ? "Kolumna" : "Nowa kolumna",
  databaseId,
  isTall: "fit",
  body: <ColumnForm databaseId={databaseId} fieldId={field?.id ?? null} />,
});

function ColumnForm({ databaseId, fieldId }: { databaseId: string; fieldId: string | null }) {
  const store = useDatabase(databaseId);
  const field = store?.fields.find(({ id }) => id === fieldId) ?? null;
  // Deleted on another device while the sheet was open
  if (!store || (fieldId && !field)) return null;
  return <Column store={store} field={field} />;
}

function Column({ store, field }: { store: DatabaseStore; field: PageField | null }) {
  const { close } = usePages();
  const { fields, rows } = store;
  const [draft, setDraft] = useState<ColumnDraft>(() => (field ? draftOf(field) : emptyDraft()));
  const change = (patch: Partial<ColumnDraft>) => setDraft((now) => ({ ...now, ...patch }));
  const clean = cleanDraft(draft);
  const isMain = field?.isTitle === true;
  const hint = field?.type === draft.type ? "" : typeHint(draft.type);
  const warning = field ? changeWarning(field, clean, rows) : "";

  const save = () => {
    close();
    if (!field) void store.addField(clean);
    else if (draftChanged(clean, field)) void store.saveField(field.id, clean);
  };

  return (
    <Form problem={columnProblem(draft, fields, field?.id ?? null)} label={field ? "Zapisz" : "Dodaj kolumnę"} onSave={save}>
      <Field label="Nazwa kolumny" placeholder="Nazwa kolumny" maxLength={60} value={draft.name} onChange={(name) => change({ name })} />
      {isMain ? (
        <Note isTight>To główna kolumna, zawsze z tekstem.</Note>
      ) : (
        <ChipLine label="Typ" first={COLUMN_TYPES.findIndex(({ type }) => type === draft.type)}>
          {COLUMN_TYPES.map(({ type, label }) => (
            <Chip key={type} isWhite role="radio" label={label} isOn={type === draft.type} onPress={() => setDraft((now) => draftWithType(now, type, field, rows))} />
          ))}
        </ChipLine>
      )}
      {hint !== "" && <Note isTight>{hint}</Note>}
      {warning !== "" && (
        <Note isTight isError>
          {warning}
        </Note>
      )}
      {hasOptions(draft.type) && <Options store={store} field={field} draft={draft} onChange={setDraft} />}
      {draft.type === "number" && <NumberLook draft={draft} onChange={setDraft} />}
      {draft.type === "date" && (
        <Card>
          <Toggle inCard label="Pokaż w Kalendarzu" detail="włącz, jeśli to termin" isOn={draft.calendar} onChange={(calendar) => change({ calendar })} />
        </Card>
      )}
      {field && !isMain && <Actions store={store} field={field} />}
    </Form>
  );
}

type PartProps = { draft: ColumnDraft; onChange: (draft: ColumnDraft) => void };

function Options({ store, field, draft, onChange }: PartProps & { store: DatabaseStore; field: PageField | null }) {
  const [newest, setNewest] = useState<string | null>(null);
  const { rows } = store;
  const { values } = field ? planColumnChange(field, draft, rows) : { values: {} as Record<string, unknown> };
  const countOf = (id: string) => (field ? rows.filter((row) => (row.id in values ? values[row.id] : row.values[field.id]) === id).length : 0);
  return (
    <CardList inset={44}>
      {draft.options.map((option, i) => {
        const count = countOf(option.id);
        const isKnown = count > 0 || field?.config.options?.some(({ id }) => id === option.id);
        return (
          <View key={option.id} style={styles.option}>
            <View style={[styles.dot, { backgroundColor: option.color || "#a1a1aa" }]} />
            <TextInput
              accessibilityLabel={`Opcja ${i + 1}`}
              placeholder="Nazwa opcji"
              placeholderTextColor="#75757c"
              autoComplete="off"
              autoFocus={option.id === newest}
              maxLength={60}
              value={option.label}
              onChangeText={(label) => onChange({ ...draft, options: draft.options.map((one) => (one.id === option.id ? { ...one, label } : one)) })}
              style={styles.optionName}
            />
            {isKnown && (
              <Txt variant="secondary" color={colors.secondary} accessibilityLabel={`Wierszy z tą opcją: ${count}`}>
                {String(count)}
              </Txt>
            )}
            <Press accessibilityLabel={`Usuń opcję: ${option.label || i + 1}`} onPress={() => onChange({ ...draft, options: draft.options.filter(({ id }) => id !== option.id) })} style={styles.remove}>
              <X size={18} color={colors.secondary} />
            </Press>
          </View>
        );
      })}
      <ActionRow
        key="add"
        label="Dodaj opcję"
        onPress={() => {
          const next = withNewOption(draft);
          setNewest(next.options.at(-1)!.id);
          onChange(next);
        }}
      />
    </CardList>
  );
}

function NumberLook({ draft, onChange }: PartProps) {
  const change = (patch: Partial<ColumnDraft>) => onChange({ ...draft, ...patch });
  return (
    <>
      <ChipLine label="Jednostka">
        {FORMATS.map(([format, { label }]) => (
          <Chip key={format} isWhite role="radio" label={label} isOn={format === draft.format} onPress={() => onChange(draftWithFormat(draft, format))} />
        ))}
      </ChipLine>
      <Segments label="Pokaż jako" options={[...SHOW_AS]} value={draft.show} onChange={(show) => change({ show })} />
      <GroupTitle>Podsumowanie pod kolumną</GroupTitle>
      <Segments label="Podsumowanie pod kolumną" options={SUMS.filter(({ value }) => value !== "sum" || draft.format !== "percent")} value={draft.sum} onChange={(sum) => change({ sum })} />
      {draft.show !== "num" && (
        <CardList>
          <View key="color" style={styles.colorRow}>
            <Txt color={colors.secondary} style={styles.grow}>
              Kolor
            </Txt>
            <View accessibilityRole="radiogroup" accessibilityLabel="Kolor" style={styles.colors}>
              {NUMBER_COLORS.map(({ color, name }, i) => (
                <Press key={color} accessibilityRole="radio" accessibilityLabel={name} accessibilityState={{ checked: draft.color === i }} onPress={() => change({ color: i })} style={styles.colorPlace}>
                  <View style={[styles.color, { backgroundColor: color }, draft.color === i && styles.chosen]} />
                </Press>
              ))}
            </View>
          </View>
          <View key="full" style={styles.fullRow}>
            <Txt color={colors.secondary} style={styles.grow}>
              Pełne przy
            </Txt>
            <TextInput
              accessibilityLabel="Pełne przy"
              placeholder={draft.format === "percent" ? "100%" : "największa"}
              placeholderTextColor="#75757c"
              keyboardType="decimal-pad"
              maxLength={40}
              value={draft.max}
              onChangeText={(max) => change({ max })}
              style={styles.full}
            />
          </View>
        </CardList>
      )}
    </>
  );
}

function Actions({ store, field }: { store: DatabaseStore; field: PageField }) {
  const { close } = usePages();
  const { fields, settings } = store;
  const hidden = settings.hidden_field_ids;
  const isHidden = hidden.includes(field.id);
  const visible = visibleFields(fields, settings);
  const at = visible.findIndex(({ id }) => id === field.id);
  // The name stays first
  return (
    <CardList>
      {at > 1 && <ActionRow key="earlier" label="Przesuń wcześniej" onPress={() => void store.moveField(field.id, at - 1)} />}
      {at > 0 && at < visible.length - 1 && <ActionRow key="later" label="Przesuń dalej" onPress={() => void store.moveField(field.id, at + 1)} />}
      <ActionRow
        key="hide"
        label={isHidden ? "Pokaż w tym widoku" : "Ukryj w tym widoku"}
        onPress={() => {
          close();
          store.setSettings({ hidden_field_ids: isHidden ? hidden.filter((id) => id !== field.id) : [...hidden, field.id] }, `${isHidden ? "Widać" : "Ukryto"}: ${field.name}`);
        }}
      />
      <ActionRow
        key="delete"
        isDanger
        label="Usuń kolumnę"
        onPress={() => {
          close();
          void store.deleteField(field.id);
        }}
      />
    </CardList>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  option: { flexDirection: "row", alignItems: "center", gap: 12, paddingLeft: 16, paddingRight: 4 },
  dot: { width: 14, height: 14, borderRadius: 7 },
  optionName: { flex: 1, minWidth: 0, minHeight: 52, padding: 0, fontFamily: fonts.regular, fontSize: 17, color: colors.text, outlineWidth: 0 },
  remove: { width: 44, height: 52, alignItems: "center", justifyContent: "center" },
  colorRow: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: 12, paddingLeft: 16, paddingRight: 6, paddingVertical: 6 },
  colors: { flexDirection: "row" },
  colorPlace: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  color: { width: 26, height: 26, borderRadius: 13 },
  chosen: { outlineWidth: 2.5, outlineColor: colors.text, outlineOffset: 2.5, outlineStyle: "solid" },
  fullRow: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: 12, paddingLeft: 16, paddingRight: 8, paddingVertical: 6 },
  full: { width: 128, height: 44, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 0, backgroundColor: colors.quiet, textAlign: "right", fontFamily: fonts.regular, fontSize: 17, color: colors.text, outlineWidth: 0 },
});
