import { randomUUID } from "expo-crypto";
import { type ReactNode, useState } from "react";
import { Keyboard, ScrollView, StyleSheet, View } from "react-native";

import { activityKinds } from "@/features/sport/activities";
import { RUN_KIND_LABEL, type RunKind } from "@/features/sport/model";

import { Button } from "~/components/button";
import { Card, CardList, Row } from "~/components/card";
import { Chip, TimeWheel } from "~/components/choices";
import { Field } from "~/components/field";
import { Press } from "~/components/press";
import { Sheet } from "~/components/sheet";
import { Txt } from "~/components/text";
import { colors, fonts } from "~/theme";

import type { Day, LoadedDay } from "./day";
import { completed, type Draft, formDays, isClosed, type Kind, KINDS, lengthText, missingIn, NAME_LIMIT, newDraft, noteOf, previewOf, readSentence, REPEATS, withStart } from "./draft";
import { Label } from "./term";
import type { Actions } from "./use-actions";
import { clockText, dayText, joined } from "./words";

export type AddStart = Kind | "quick";
type Props = { start: AddStart; isOpen: boolean; onClose: () => void; data: LoadedDay; day: Day; actions: Actions };
type Wheel = "start" | "end" | null;

const EXAMPLES = ["bieg 10 km jutro 18:00", "siłownia push pt 17:00", "tenis sob 10–12", "blok nauka matma jutro 8–10", "sen 23:40–7:10", "nawyk woda 2 l"];

// One sheet for the sentence and the full form, which opens in its place
export function AddSheet({ start, isOpen, onClose, data, day, actions }: Props) {
  const [text, setText] = useState("");
  const [form, setForm] = useState(() => (start === "quick" ? null : newDraft(start, data, day)));
  const [wheel, setWheel] = useState<Wheel>(null);
  const [expenseId] = useState(randomUUID);
  const frame = { open: isOpen, onClose };
  const save = (draft: Draft) => void actions.add(draft, expenseId, onClose);

  if (form) {
    return (
      <Sheet {...frame} title={KINDS[form.kind].title}>
        <Form draft={form} onChange={setForm} wheel={wheel} onWheel={setWheel} data={data} day={day} onSave={() => save(form)} />
      </Sheet>
    );
  }
  const openForm = (draft: Draft) => {
    const next = completed(draft, data, day);
    setForm(next);
    setWheel(draft.startMin === null && draft.kind !== "habit" ? "start" : null);
  };
  return (
    <Sheet {...frame} title="Dodaj" subtitle="Dzień i godzinę rozpoznamy z tekstu">
      <Quick text={text} onChange={setText} data={data} day={day} onSave={save} onForm={openForm} />
    </Sheet>
  );
}

type QuickProps = Pick<Props, "data" | "day"> & { text: string; onChange: (text: string) => void; onSave: (draft: Draft) => void; onForm: (draft: Draft) => void };

function Quick({ text, onChange, data, day, onSave, onForm }: QuickProps) {
  const isEmpty = !text.trim();
  const draft = isEmpty ? null : readSentence(text, data, day);
  const noConsent = draft !== null && isClosed(draft.kind, data);
  const missing = draft && missingIn(draft);
  const examples = EXAMPLES.filter((example) => !isClosed(readSentence(example, data, day).kind, data));
  return (
    <>
      <Field label="Co chcesz dodać?" value={text} onChange={onChange} canClear autoFocus placeholder={`Np. ${data.hasHealth ? "bieg 10 km jutro 7:00" : "blok nauka jutro 18–20"}`} maxLength={200} returnKeyType="done" />
      {draft ? (
        <>
          <Card style={styles.preview}>
            {previewOf(draft, data, day).map(([label, value]) => (
              <View key={label} accessible style={styles.cell}>
                <Txt variant="secondary" color={colors.secondary}>
                  {label}
                </Txt>
                <Txt style={styles.value}>{value}</Txt>
              </View>
            ))}
          </Card>
          <Txt variant="secondary" color={noConsent ? colors.danger : colors.secondary} accessibilityLiveRegion="polite" style={styles.note}>
            {noConsent ? "To dane o zdrowiu. Włącz je w Ustawieniach, w zakładce Konto." : missing && missing.field !== "start" ? missing.message : noteOf(draft, data, day)}
          </Txt>
        </>
      ) : (
        <View style={styles.chips}>
          {examples.map((example) => (
            <Chip key={example} label={example} onPress={() => onChange(example)} />
          ))}
        </View>
      )}
      <Button label={!draft ? "Dodaj" : missing && !noConsent ? "Uzupełnij i dodaj" : KINDS[draft.kind].button} disabled={!draft || noConsent} onPress={() => draft && (missing ? onForm(draft) : onSave(draft))} />
      <Press disabled={noConsent} onPress={() => onForm(draft ?? newDraft("block", data, day))} style={styles.link}>
        <Txt color={colors.link} style={styles.linkText}>
          Otwórz pełny formularz
        </Txt>
      </Press>
    </>
  );
}

type FormProps = Pick<Props, "data" | "day"> & { draft: Draft; onChange: (draft: Draft) => void; wheel: Wheel; onWheel: (wheel: Wheel) => void; onSave: () => void };

function Form({ draft, onChange, wheel, onWheel, data, day, onSave }: FormProps) {
  const [error, setError] = useState<string | null>(null);
  const { kind } = draft;
  const { today } = day;
  const { clock } = data.profile;
  const change = (part: Partial<Draft>) => {
    setError(null);
    onChange({ ...draft, ...part });
  };
  const save = () => {
    const missing = missingIn(draft);
    if (!missing) return onSave();
    setError(missing.message);
    if (missing.field) onWheel(missing.field);
  };
  const toggle = (field: "start" | "end") => {
    Keyboard.dismiss();
    if (draft[`${field}Min`] === null) change({ [`${field}Min`]: 480 });
    onWheel(wheel === field ? null : field);
  };
  const time = (field: "start" | "end", label: string) => {
    const value = draft[`${field}Min`];
    return (
      <View key={field}>
        <Row
          title={label}
          accessibilityState={{ expanded: wheel === field }}
          onPress={() => toggle(field)}
          isPlain
          trailing={
            <View style={styles.time}>
              <Txt style={styles.timeText}>{value === null ? "—" : joined(clockText(value, clock), field === "end" && lengthText(draft))}</Txt>
            </View>
          }
        />
        {wheel === field && value !== null && (
          <>
            <TimeWheel
              value={value}
              onChange={(next) => {
                setError(null);
                onChange(field === "start" ? withStart(draft, next) : { ...draft, endMin: next });
              }}
            />
            {kind === "habit" ? (
              <Press
                onPress={() => {
                  change({ startMin: null });
                  onWheel(null);
                }}
                style={styles.link}
              >
                <Txt color={colors.link} style={styles.linkText}>
                  Bez godziny
                </Txt>
              </Press>
            ) : (
              <View style={styles.wheelEnd} />
            )}
          </>
        )}
      </View>
    );
  };
  const activity = kind === "other" ? activityKinds(data.kinds ?? []) : [];
  const hasDistance = kind === "run" || activity.find((item) => item.name === draft.choice)?.hasDistance === true;

  return (
    <>
      {(kind === "block" || kind === "habit" || kind === "expense") && (
        <Field label="Nazwa" value={draft.title} onChange={(title) => change({ title })} placeholder={{ block: "Nazwa bloku", habit: "Nazwa, np. Woda 2 l", expense: "Na co, np. obiad" }[kind]} maxLength={NAME_LIMIT[kind]} />
      )}
      {(hasDistance || kind === "expense") && (
        <Field label={kind === "expense" ? "Kwota" : "Dystans"} value={draft.amount} onChange={(amount) => change({ amount })} unit={kind === "expense" ? (data.trip?.context.currency ?? "zł") : "km"} placeholder={kind === "expense" ? "24,50" : kind === "run" ? "10" : "20"} keyboardType="decimal-pad" maxLength={10} />
      )}
      {kind === "block" && <Choice label="Kategoria" options={[...data.categories.map(({ id, name }) => ({ value: id as string | null, label: name })), { value: null, label: "Bez kategorii" }]} value={draft.choice} onChange={(choice) => change({ choice })} />}
      {kind === "run" && <Choice label="Rodzaj" options={(Object.keys(RUN_KIND_LABEL) as RunKind[]).map((value) => ({ value, label: RUN_KIND_LABEL[value] }))} value={draft.runKind} onChange={(runKind) => change({ runKind })} />}
      {kind === "gym" && <Choice label="Szablon" options={[...(data.templates ?? []).map(({ id, name }) => ({ value: id as string | null, label: name })), { value: null, label: "Bez szablonu" }]} value={draft.choice} onChange={(choice) => change({ choice })} />}
      {kind === "other" && <Choice label="Sport" options={activity.map(({ name }) => ({ value: name, label: name }))} value={draft.choice ?? ""} onChange={(choice) => change({ choice, ...(!activity.find((item) => item.name === choice)?.hasDistance && { amount: "" }) })} />}
      {kind === "habit" && <Choice label="Powtarzanie" options={REPEATS} value={draft.choice ?? "daily"} onChange={(choice) => change({ choice })} />}
      {kind !== "sleep" && kind !== "habit" && kind !== "expense" && (
        <View>
          <Label>Dzień</Label>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={styles.days} contentContainerStyle={styles.dayChips} accessibilityRole="radiogroup" accessibilityLabel="Dzień">
            {formDays(draft.date, today).map((date) => (
              <Chip key={date} role="radio" label={dayText(date, today)} isOn={date === draft.date} onPress={() => change({ date })} />
            ))}
          </ScrollView>
        </View>
      )}
      {kind !== "expense" && <CardList>{kind === "habit" ? [time("start", "Godzina")] : kind === "sleep" ? [time("start", "Zaśnięcie"), time("end", "Pobudka")] : [time("start", "Od"), time("end", "Do")]}</CardList>}
      {error && (
        <Txt variant="secondary" color={colors.danger} accessibilityRole="alert" style={styles.note}>
          {error}
        </Txt>
      )}
      <Txt variant="secondary" color={colors.secondary} style={styles.note}>
        {noteOf(draft, data, day)}
      </Txt>
      <Button label={KINDS[kind].button} onPress={save} />
    </>
  );
}

type ChoiceProps<Value> = { label: string; options: { value: Value; label: string }[]; value: Value; onChange: (value: Value) => void };

function Choice<Value extends string | null>({ label, options, value, onChange }: ChoiceProps<Value>): ReactNode {
  return (
    <View>
      <Label>{label}</Label>
      <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {options.map((option) => (
          <Chip key={option.value ?? "none"} role="radio" label={option.label} isOn={option.value === value} onPress={() => onChange(option.value)} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  preview: { paddingVertical: 14, paddingHorizontal: 18, flexDirection: "row", flexWrap: "wrap", rowGap: 12 },
  cell: { width: "50%", paddingRight: 12 },
  value: { fontFamily: fonts.semibold },
  note: { paddingHorizontal: 4 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  days: { marginHorizontal: -16 },
  dayChips: { gap: 8, paddingHorizontal: 16 },
  link: { height: 44, alignItems: "center", justifyContent: "center" },
  linkText: { fontFamily: fonts.medium, fontSize: 15 },
  time: { minHeight: 36, borderRadius: 12, backgroundColor: colors.quiet, paddingHorizontal: 12, justifyContent: "center" },
  timeText: { fontVariant: ["tabular-nums"] },
  wheelEnd: { height: 8 },
});
