import Minus from "lucide-react-native/icons/minus";
import Plus from "lucide-react-native/icons/plus";
import { useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";

import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { estimateMinutes, plPlural, sportStatus } from "@/features/sport/model";
import { weekStartOf } from "@/features/sport/overview-model";
import { freeTimes } from "@/features/sport/plan-times";

import { Button } from "~/components/button";
import { Card, CardList } from "~/components/card";
import { Chip, Chips, RadioMark, Segments } from "~/components/choices";
import { ValueRow } from "~/components/form-rows";
import { Press } from "~/components/press";
import type { SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { clockText, joined, spanText } from "~/screens/today/words";
import { colors, fonts } from "~/theme";

import { DEFAULT_START, PLAN_RUN_KINDS, type PlanDraft, readPlan, RUN_KINDS, stepKm, stepPace } from "./form-model";
import { SportPicker, usePickers } from "./form-parts";
import { Label, Note } from "./look";
import { colorsOf, dayWord, isAhead, type Kind, lengthText, letterOf } from "./model";
import { useSport } from "./provider";
import { clashText, useBusy } from "./use-busy";

export type PlanProps = { draft: PlanDraft; change: (next: Partial<PlanDraft>) => void };
const KINDS: { value: Kind; label: string }[] = [{ value: "gym", label: "Siłownia" }, { value: "run", label: "Bieg" }, { value: "other", label: "Inny sport" }];

// The draft lives above, because the title follows it
export function planParts(id: number, props: PlanProps, subtitle: string): SheetParts {
  const { draft } = props;
  if (draft.step === 2) return { title: "Kiedy?", subtitle, body: <When key={id} {...props} /> };
  return { title: draft.item ? "Zmień trening" : "Zaplanuj trening", body: <What key={id} {...props} /> };
}

export function ChoiceRow({ title, detail, isOn, onPress }: { title: string; detail: string; isOn: boolean; onPress: () => void }) {
  return (
    <Press accessibilityRole="radio" accessibilityLabel={joined(title, detail)} accessibilityState={{ checked: isOn }} onPress={onPress} style={styles.choice}>
      <View style={styles.grow}>
        <Txt variant="bodyStrong" style={styles.numeric}>
          {title}
        </Txt>
        <Txt variant="secondary" color={colors.secondary}>
          {detail}
        </Txt>
      </View>
      <RadioMark isOn={isOn} />
    </Press>
  );
}

function What({ draft, change }: PlanProps) {
  const { data } = useSport();
  const plan = readPlan(draft, data);
  // Another workout has another length, so the time is looked for again, unless it was chosen
  const reset = (next: Partial<PlanDraft>) => change({ minutes: null, ...(!draft.isOwnTime && { startMin: null }), ...next });
  const { copyOf } = draft;
  return (
    <>
      {/* The server keeps the kind of a workout for good */}
      {!draft.item && <Segments label="Rodzaj" options={KINDS} value={draft.kind} onChange={(kind) => reset({ kind, copyOf: null })} />}
      {draft.kind === "gym" && (
        <CardList>
          {copyOf && <ChoiceRow key="copy" title={copyOf.title} detail="kopia treningu" isOn onPress={() => {}} />}
          {data.templates
            .filter(({ id, items }) => items.length > 0 || id === draft.templateId)
            .map(({ id, name, items }) => (
              <ChoiceRow key={id} title={name} detail={`${plPlural(items.length, "ćwiczenie", "ćwiczenia", "ćwiczeń")}, ok. ${estimateMinutes(items)} min`} isOn={!copyOf && id === draft.templateId} onPress={() => reset({ templateId: id, copyOf: null })} />
            ))}
          <ChoiceRow key="none" title="Bez szablonu" detail="ćwiczenia wybierzesz na treningu" isOn={!copyOf && draft.templateId === null} onPress={() => reset({ templateId: null, copyOf: null })} />
        </CardList>
      )}
      {draft.kind === "run" && (
        <>
          <Chips label="Rodzaj biegu">
            {[...PLAN_RUN_KINDS, ...RUN_KINDS.filter(([kind]) => kind === "race" && (draft.item ?? draft.copyOf)?.runKind === kind)].map(([kind, label]) => (
              <Chip key={kind} role="radio" isWhite label={label} isOn={kind === draft.runKind} onPress={() => change({ runKind: kind })} />
            ))}
          </Chips>
          <CardList>
            <NumberRow label="Dystans, km" about="Dystans" value={draft.km} onChange={(km) => reset({ km })} onStep={(by) => reset({ km: stepKm(draft.km, by) })} />
            <NumberRow label="Tempo, min/km" about="Tempo" isTime value={draft.pace} onChange={(pace) => reset({ pace })} onStep={(by) => reset({ pace: stepPace(draft.pace, by * 5) })} />
          </CardList>
          <Note isError={plan.isKmBad || plan.isPaceBad}>{plan.runNote}</Note>
        </>
      )}
      {draft.kind === "other" && <SportPicker hasAll choice={draft} item={draft.item ?? copyOf} onChange={change} />}
      <Button label="Dalej: kiedy" disabled={!plan.canGoOn} onPress={() => change({ step: 2 })} />
    </>
  );
}

function NumberRow({ label, about, value, isTime, onChange, onStep }: { label: string; about: string; value: string; isTime?: boolean; onChange: (text: string) => void; onStep: (by: 1 | -1) => void }) {
  return (
    <View style={styles.number}>
      <Txt style={styles.grow}>{label}</Txt>
      <Press accessibilityLabel={`Mniej: ${about}`} onPress={() => onStep(-1)} style={styles.step}>
        <Minus size={18} color={colors.text} strokeWidth={2.5} />
      </Press>
      <TextInput accessibilityLabel={label} value={value} onChangeText={onChange} keyboardType={isTime ? "numbers-and-punctuation" : "decimal-pad"} autoComplete="off" style={styles.input} />
      <Press accessibilityLabel={`Więcej: ${about}`} onPress={() => onStep(1)} style={styles.step}>
        <Plus size={18} color={colors.text} strokeWidth={2.5} />
      </Press>
    </View>
  );
}

function When({ draft, change }: PlanProps) {
  const { data, sport, actions, close } = useSport();
  const { pickDay, pickTime, pickLength } = usePickers();
  const { clock } = sport;
  const { day, item } = draft;
  const { clock: format, weekStart } = data.profile;
  const { minutes } = readPlan(draft, data);
  const { busy, hasFailed } = useBusy(item?.key ?? null, day);
  // The first week of days starts today, a later one with its own first day
  const [first] = useState(() => (day > addDays(clock.today, 6) ? weekStartOf(day, weekStart) : clock.today));
  const from = day >= first && day <= addDays(first, 6) ? first : day > addDays(clock.today, 6) ? weekStartOf(day, weekStart) : clock.today;
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i)).filter((date) => date >= clock.today);
  const onDay = (date: IsoDate) => sport.visible.filter((other) => other.date === date && other.key !== item?.key && isAhead(sportStatus(other, clock)));
  const slots = busy ? freeTimes(busy, day, minutes, clock) : [];
  const startMin = draft.startMin ?? slots.at(-1)?.startMin ?? DEFAULT_START;
  const clash = clashText(busy, day, startMin, minutes, format);
  const setDay = (date: IsoDate) => change({ day: date, ...(!draft.isOwnTime && { startMin: null }) });
  const others = onDay(day);
  const isPastNow = day < clock.today || (day === clock.today && startMin < clock.nowMin);
  return (
    <>
      <Card style={styles.days}>
        {days.map((date) => {
          const isOn = date === day;
          const isToday = date === clock.today;
          return (
            <Press key={date} accessibilityLabel={dayWord(date, clock.today)} accessibilityState={{ selected: isOn }} onPress={() => setDay(date)} containerStyle={styles.grow} style={styles.day}>
              <Txt variant="caption" color={colors.secondary}>
                {letterOf(date)}
              </Txt>
              <View style={[styles.circle, isOn && { backgroundColor: isToday ? colors.now : colors.text }]}>
                <Txt color={isOn ? "#ffffff" : isToday ? colors.now : colors.text} maxFontSizeMultiplier={1.2} style={[styles.dayNumber, (isOn || isToday) && styles.strong]}>
                  {Number(date.slice(8))}
                </Txt>
              </View>
              <View style={styles.marks}>
                {onDay(date).slice(0, 2).map((other) => (
                  <View key={other.key} style={[styles.mark, { backgroundColor: colorsOf(other).bar }]} />
                ))}
              </View>
            </Press>
          );
        })}
      </Card>
      <CardList>
        <ValueRow label="Inny dzień" value={days.includes(day) && from === clock.today ? "Wybierz" : dayWord(day, clock.today)} isOpen={false} onPress={() => pickDay(day, setDay, { from: clock.today })} />
        {draft.kind !== "run" && <ValueRow label="Czas trwania" value={lengthText(minutes * 60)} isOpen={false} onPress={() => pickLength(minutes, (length) => change({ minutes: length, ...(!draft.isOwnTime && { startMin: null }) }))} />}
      </CardList>
      {others.length > 0 && <Note>{`Tego dnia masz już: ${others.map(({ title }) => title).join(", ")}.`}</Note>}
      <View>
        <Label>Wolne w Kalendarzu</Label>
        {(!busy || hasFailed || slots.length === 0) && (
          <View style={styles.before}>
            <Note>{hasFailed ? "Nie udało się sprawdzić Kalendarza." : busy ? "Tego dnia nie ma wolnego miejsca." : "Sprawdzam Kalendarz."}</Note>
          </View>
        )}
        <CardList>
          {!hasFailed &&
            slots.map(({ label, startMin: from, until }) => (
              <ChoiceRow key={from} title={spanText(from, minutes, format)} detail={`${label}, ${until === null ? "potem wolne" : `wolne do ${clockText(until, format)}`}`} isOn={!draft.isOwnTime && from === startMin} onPress={() => change({ startMin: from, isOwnTime: false })} />
            ))}
          <ValueRow key="own" label="Inna godzina" value={busy || draft.isOwnTime ? clockText(startMin, format) : "–"} isOpen={false} onPress={() => pickTime(startMin, (min) => change({ startMin: min, isOwnTime: true }))} />
        </CardList>
      </View>
      {clash && <Note isWarning>{clash}</Note>}
      {isPastNow && <Note isWarning>Ta godzina już minęła. Wybierz późniejszą.</Note>}
      <View style={styles.buttons}>
        <Button label={`${item ? "Zapisz" : "Zaplanuj na"}${item ? ":" : ""} ${dayWord(day, clock.today)}, ${clockText(startMin, format)}`} disabled={(!busy && !draft.isOwnTime) || isPastNow} onPress={() => void actions.savePlan(draft, startMin, close)} />
        {(!sport.own || item) && <Button kind="quiet" label="Zmień trening" onPress={() => change({ step: 1 })} />}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  strong: { fontFamily: fonts.semibold },
  numeric: { fontVariant: ["tabular-nums"] },
  choice: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 60, paddingHorizontal: 16, paddingVertical: 9 },
  number: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 60, paddingLeft: 16, paddingRight: 12, paddingVertical: 8 },
  step: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.quiet, alignItems: "center", justifyContent: "center" },
  input: { width: 72, height: 44, padding: 0, textAlign: "center", fontFamily: fonts.semibold, fontSize: 17, color: colors.text, fontVariant: ["tabular-nums"], outlineWidth: 0 },
  days: { flexDirection: "row", paddingTop: 8, paddingHorizontal: 6, paddingBottom: 4 },
  day: { height: 74, alignItems: "center", gap: 2, paddingTop: 4 },
  circle: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  dayNumber: { fontFamily: fonts.medium, fontSize: 18, lineHeight: 22, fontVariant: ["tabular-nums"] },
  marks: { height: 4, flexDirection: "row", gap: 1.5 },
  mark: { width: 14, height: 4, borderRadius: 2 },
  before: { paddingBottom: 8 },
  buttons: { gap: 10 },
});
