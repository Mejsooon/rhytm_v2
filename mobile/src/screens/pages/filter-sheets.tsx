import { useState } from "react";

import { condError, type FilterCond, filterChip, filterKind, isReady, needsNoValue, newCond, operators, type PageField, readyFilters } from "@/features/pages/page-model";

import { Chip, ChipLine, Chips, Segments } from "~/components/choices";
import { Field } from "~/components/field";
import { DeleteButton, Form } from "~/screens/learn/look";

import { isPill } from "./cell";
import { DayField } from "./day-field";
import { ActionRow, Group, GroupTitle, NavRow } from "./look";
import { type PagesSheet, useDatabase, usePages } from "./provider";

export const filterSheet = (databaseId: string): PagesSheet => ({ title: "Filtr i sortowanie", databaseId, body: <Filters databaseId={databaseId} /> });
// `at`: which one is changed; null for a new one
const conditionSheet = (databaseId: string, at: number | null): PagesSheet => ({ title: at === null ? "Nowy warunek" : "Warunek", databaseId, isTall: "fit", body: <Condition databaseId={databaseId} at={at} /> });

function chipText(cond: FilterCond, fields: PageField[]): string {
  const name = fields.find(({ id }) => id === cond.field_id)?.name ?? "";
  const text = filterChip(cond, fields) ?? name;
  return cond.op === "in" && text !== name ? `${name} to ${text.slice(name.length + 2)}` : text;
}

function Filters({ databaseId }: { databaseId: string }) {
  const { open } = usePages();
  const store = useDatabase(databaseId);
  if (!store) return null;
  const { fields, settings } = store;
  const sort = settings.sort[0];
  return (
    <>
      <Group title="Warunki" note={settings.filters.length > 1 ? "Widać wiersze, które spełniają wszystkie warunki." : undefined}>
        {settings.filters.map((cond, i) => (
          <NavRow key={i} label={chipText(cond, fields)} onPress={() => open(conditionSheet(databaseId, i))} />
        ))}
        <ActionRow key="add" label="Dodaj warunek" onPress={() => open(conditionSheet(databaseId, null))} />
      </Group>
      <GroupTitle>Sortuj według</GroupTitle>
      <ChipLine label="Sortuj według" first={fields.findIndex(({ id }) => id === sort?.field_id) + 1}>
        <Chip isWhite role="radio" label="Bez sortowania" isOn={!sort} onPress={() => store.setSettings({ sort: [] })} />
        {fields.map(({ id, name }) => (
          <Chip key={id} isWhite role="radio" label={name} isOn={sort?.field_id === id} onPress={() => store.setSettings({ sort: [{ field_id: id, dir: sort?.dir ?? "asc" }] })} />
        ))}
      </ChipLine>
      {sort && (
        <Segments
          label="Kierunek"
          options={[
            { value: "asc", label: "Rosnąco" },
            { value: "desc", label: "Malejąco" },
          ]}
          value={sort.dir}
          onChange={(dir) => store.setSettings({ sort: [{ ...sort, dir }] })}
        />
      )}
    </>
  );
}

function Condition({ databaseId, at }: { databaseId: string; at: number | null }) {
  const { open } = usePages();
  const store = useDatabase(databaseId)!;
  const { fields, settings, today } = store;
  const [cond, setCond] = useState<FilterCond>(() => (at !== null && settings.filters[at]) || newCond(fields.find(isPill) ?? fields[0]));
  const field = fields.find(({ id }) => id === cond.field_id);
  if (!field) return null;
  const kind = filterKind(field);
  const text = Array.isArray(cond.value) ? "" : String(cond.value ?? "");
  const chosen = Array.isArray(cond.value) ? (cond.value as string[]) : [];
  const set = (value: unknown) => setCond({ ...cond, value });
  const problem = isReady(cond, fields) ? "" : (condError(cond, field) ?? (kind === "pill" || (kind === "date" && cond.op !== "within_days") ? "Wybierz wartość" : "Wpisz wartość"));
  const save = (filters: FilterCond[]) => {
    store.setSettings({ filters });
    open(filterSheet(databaseId));
  };
  const choices = operators(field, cond.op);
  return (
    <Form
      problem={problem}
      label={at === null ? "Dodaj warunek" : "Zapisz warunek"}
      onSave={() => {
        const [ready] = readyFilters([cond], fields);
        save(at === null ? [...settings.filters, ready] : settings.filters.map((old, i) => (i === at ? ready : old)));
      }}
    >
      <ChipLine label="Kolumna" first={fields.indexOf(field)}>
        {fields.map((one) => (
          <Chip key={one.id} isWhite role="radio" label={one.name} isOn={one.id === field.id} onPress={() => one.id !== field.id && setCond(newCond(one))} />
        ))}
      </ChipLine>
      <ChipLine label="Porównanie" first={choices.findIndex(({ op }) => op === cond.op)}>
        {choices.map(({ op, label }) => {
          // Days and a number of days are not the same value
          const keeps = !needsNoValue(op) && (op === "within_days") === (cond.op === "within_days") && !needsNoValue(cond.op);
          return <Chip key={op} isWhite role="radio" label={label} isOn={op === cond.op} onPress={() => setCond(keeps ? { ...cond, op } : { ...newCond(field), op })} />;
        })}
      </ChipLine>
      {!needsNoValue(cond.op) &&
        (kind === "pill" ? (
          <Chips label="Wartość">
            {(field.config.options ?? []).map(({ id, label }) => (
              <Chip key={id} isWhite label={label} isOn={chosen.includes(id)} onPress={() => set(chosen.includes(id) ? chosen.filter((one) => one !== id) : [...chosen, id])} />
            ))}
          </Chips>
        ) : cond.op === "within_days" ? (
          <Field label="Wartość" placeholder="Liczba dni, np. 30" value={text} onChange={set} keyboardType="number-pad" />
        ) : kind === "date" ? (
          <DayField key={cond.op} label="Dzień" value={text} today={today} onChange={set} />
        ) : (
          <Field label="Wartość" placeholder="Wartość" value={text} onChange={set} keyboardType={kind === "num" ? "decimal-pad" : "default"} />
        ))}
      {at !== null && <DeleteButton label="Usuń warunek" onPress={() => save(settings.filters.filter((_, i) => i !== at))} />}
    </Form>
  );
}
