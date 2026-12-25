// The card "Uzupełnij": rows that were found to be missing, and values that only the person can give
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { isWorking, statusOf, titleOf } from "@/features/assistant/changes/card-texts";
import { type BlockDecision, type FillCard, type FillRow, lastDue } from "@/features/assistant/changes/fill";
import { DECISION_LABELS, type Draft, fillDay, firstDay, GAP_SOURCES, nightOf, readDraft, withValue } from "@/features/assistant/changes/fill-draft";
import { localDate } from "@/features/assistant/chat-texts";
import { hours } from "@/features/assistant/context/facts";
import { shortDay } from "@/features/sport/week-model";

import { Card } from "~/components/card";
import { CheckMark, Chip, Chips, TimeWheel } from "~/components/choices";
import { Expandable } from "~/components/form-rows";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { MonthPicker } from "~/screens/calendar/month-picker";
import { minTime, timeMin } from "~/screens/habits/night-model";
import { clockText } from "~/screens/today/words";
import { colors } from "~/theme";
import { useNow } from "~/utils/use-now";

import { type CardButton, CardButtons, CardHead, type CardProps, CONFLICT_BUTTONS, Note, phoneStatus } from "./card-parts";
import { SOURCE_LOOKS } from "./look";
import { useChange } from "./use-change";

// Where the wheels start, once the person has opened them
const USUAL_NIGHT = { sleptAt: "23:30", wokeAt: "07:00" };

export function FillGapCard({ change, card, above, chat, clock }: CardProps & { card: FillCard }) {
  const { pending, problem, click, leave } = useChange(change, chat);
  const { state, isExpired } = change;
  const [draft, setDraft] = useState<Draft>({});
  const [isReopened, setReopened] = useState(false);
  const isOpen = !isExpired && !isWorking(change) && (state !== "declined" || isReopened);
  const { values, isBroken } = readDraft(draft);
  const [status] = pending ? ["zapisuję…"] : statusOf(isOpen && state === "declined" ? { ...change, state: "open" } : change);
  const buttons: CardButton[] = problem?.isConflict
    ? CONFLICT_BUTTONS(click, leave)
    : isOpen
      ? [...(state !== "failed" ? [{ label: "Nie teraz", onPress: () => (isReopened ? setReopened(false) : void click("decline")) }] : []), { label: `Zapisz (${values.length})`, look: "black" as const, disabled: isBroken || values.length === 0, onPress: () => void click(values) }]
      : state === "declined" && !isExpired
        ? [{ label: "Jednak uzupełnij", onPress: () => setReopened(true) }]
        : [];
  const more = card.total > card.rows.length ? `Pokazane ${card.rows.length} z ${card.total}. ` : "";
  return (
    <Card accessibilityLabel={titleOf(change)}>
      <CardHead look={SOURCE_LOOKS[GAP_SOURCES[card.gap]]} title={titleOf(change)} status={phoneStatus(status)} />
      {isOpen && (
        <View pointerEvents={pending ? "none" : "auto"}>
          <Rows card={card} draft={draft} onChange={setDraft} clock={clock} />
        </View>
      )}
      {problem && <Note isError>{problem.message}</Note>}
      {isOpen && <Note>{`${more}${isBroken ? "Zaśnięcie i pobudka muszą być o różnych godzinach." : "Puste zostaną bez zmian."}`}</Note>}
      {!problem && change.note && !above.includes(change.note) && <Note>{change.note}</Note>}
      {buttons.length > 0 ? <CardButtons buttons={buttons} disabled={pending} /> : <View style={styles.end} />}
    </Card>
  );
}

type RowsProps = { card: FillCard; draft: Draft; onChange: (draft: Draft) => void; clock: CardProps["clock"] };
function Rows({ card: { gap, rows }, draft, onChange, clock }: RowsProps) {
  const today = localDate(useNow().toISOString(), clock.timezone);
  // The open calendar or wheel: of a row, or of all rows at once
  const [open, setOpen] = useState<string | null>(null);
  const toggle = (key: string) => setOpen(open === key ? null : key);
  const detailOf = ({ date, detail }: FillRow) => [date && fillDay(date, today), detail].filter(Boolean).join(", ");
  const set = (row: number, value: Draft[number] | null) => onChange(withValue(draft, row, value));

  return (
    <>
      {gap === "due" && rows.length > 1 && (
        <Expandable label="Wszystkie puste" value="Wybierz dzień" isOpen={open === "all"} onToggle={() => toggle("all")}>
          <MonthPicker
            value={null}
            today={today}
            weekStart={clock.weekStart}
            from={today}
            to={lastDue(today)}
            onChange={(date) => {
              onChange({ ...Object.fromEntries(rows.flatMap((row, i) => (date >= firstDay(row.min, today) ? [[i, date]] : []))), ...draft });
              setOpen(null);
            }}
          />
        </Expandable>
      )}
      {rows.map((row, i) => {
        const { label, min, suggested } = row;
        const value = draft[i];
        const detail = detailOf(row);
        const text = (
          <View style={styles.grow}>
            <Txt variant="bodyStrong">{label}</Txt>
            {detail !== "" && (
              <Txt variant="secondary" color={colors.secondary}>
                {detail}
              </Txt>
            )}
          </View>
        );
        if (gap === "habits") {
          return (
            <Press key={i} accessibilityRole="checkbox" accessibilityLabel={`${label}, ${detail}`} accessibilityState={{ checked: value === true }} onPress={() => set(i, value === true ? null : true)} style={styles.check}>
              <CheckMark isOn={value === true} />
              {text}
            </Press>
          );
        }
        if (gap === "blocks") {
          return (
            <View key={i} style={styles.row}>
              {text}
              <Chips label={`${label}, ${detail}`} isTight>
                {DECISION_LABELS.map(([key, name]: [BlockDecision, string]) => (
                  <Chip key={key} isTight role="radio" label={name} isOn={value === key} onPress={() => set(i, value === key ? null : key)} />
                ))}
              </Chips>
            </View>
          );
        }
        if (gap === "due") {
          const from = firstDay(min, today);
          const day = typeof value === "string" ? value : null;
          return (
            <View key={i}>
              <View style={styles.row}>
                {text}
                <Chips label={`Termin: ${label}`} isTight>
                  {suggested && suggested.value >= from && !day && <Chip isTight isGreen label={suggested.label} accessibilityLabel={`${suggested.label}, wybierz dla: ${label}`} onPress={() => set(i, suggested.value)} />}
                  <Chip isTight isOn={day !== null} label={day ? shortDay(day) : "Wybierz dzień"} accessibilityLabel={`${day ? shortDay(day) : "Wybierz dzień"}: ${label}`} onPress={() => toggle(String(i))} />
                  {day && <Chip isTight label="Wyczyść" accessibilityLabel={`Wyczyść termin: ${label}`} onPress={() => set(i, null)} />}
                </Chips>
              </View>
              {open === String(i) && (
                <MonthPicker
                  value={day}
                  today={today}
                  weekStart={clock.weekStart}
                  from={from}
                  to={lastDue(today)}
                  onChange={(date) => {
                    set(i, date);
                    setOpen(null);
                  }}
                />
              )}
            </View>
          );
        }
        const night = typeof value === "object" ? value : null;
        const length = night && nightOf(night)?.minutes;
        return (
          <View key={i}>
            <View style={styles.row}>
              {text}
              {night ? (
                <Chips label={`Noc: ${label}`} isTight>
                  <Chip isTight isOn label={length ? hours(length) : "0 h"} onPress={() => setOpen(null)} />
                  <Chip isTight label="Wyczyść" accessibilityLabel={`Wyczyść noc: ${label}`} onPress={() => set(i, null)} />
                </Chips>
              ) : (
                <Chips label={`Noc: ${label}`} isTight>
                  <Chip isTight label="Podaj godziny" accessibilityLabel={`Podaj godziny: ${label}`} onPress={() => { set(i, USUAL_NIGHT); setOpen(`${i} sleptAt`); }} />
                </Chips>
              )}
            </View>
            {night &&
              (["sleptAt", "wokeAt"] as const).map((key) => (
                <Expandable key={key} label={key === "sleptAt" ? "Zaśnięcie" : "Pobudka"} value={clockText(timeMin(night[key]), clock.clock)} isOpen={open === `${i} ${key}`} onToggle={() => toggle(`${i} ${key}`)}>
                  <TimeWheel value={timeMin(night[key])} onChange={(min) => set(i, { ...night, [key]: minTime(min) })} />
                </Expandable>
              ))}
          </View>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  end: { height: 8 },
  row: { gap: 8, paddingVertical: 8, paddingHorizontal: 16 },
  check: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 6, paddingHorizontal: 16 },
});
