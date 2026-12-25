import ArrowRight from "lucide-react-native/icons/arrow-right";
import CalendarDays from "lucide-react-native/icons/calendar-days";
import Check from "lucide-react-native/icons/check";
import Minus from "lucide-react-native/icons/minus";
import Pencil from "lucide-react-native/icons/pencil";
import Trash2 from "lucide-react-native/icons/trash-2";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { addDays } from "@/features/calendar/view-range";
import { formatPace, plPlural, type SkipReason, SKIP_REASONS, type SportItem, sportStatus } from "@/features/sport/model";
import { freeTimes } from "@/features/sport/plan-times";

import { Button } from "~/components/button";
import { Card, CardList, Row } from "~/components/card";
import { Chip, Chips, Segments } from "~/components/choices";
import { ValueRow } from "~/components/form-rows";
import { Press } from "~/components/press";
import type { SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { capital, spanText } from "~/screens/today/words";
import { colors, fonts } from "~/theme";

import { usePickers } from "./form-parts";
import { Go, KindTile, Label, LinkRow, Note } from "./look";
import { dayWord, isAhead, kmText, plannedPace, type Sport } from "./model";
import { ChoiceRow } from "./plan-sheet";
import { useSport } from "./provider";
import { useBusy } from "./use-busy";

const whenText = (item: SportItem, { clock, details }: Sport) => `${capital(dayWord(item.date, clock.today))}, ${spanText(item.startMin, item.durationMin, details.profile.clock)}`;

export const addParts = (id: number): SheetParts => ({ title: "Dodaj trening", body: <Add key={id} /> });

function Add() {
  const { data, sport, openRun, openActivity, openPlan, openPast, startGym } = useSport();
  const { own } = sport;
  const row = (kind: "gym" | "run" | "other", title: string, onPress: () => void) => <Row key={kind} title={title} leading={<KindTile item={{ kind }} />} trailing={<Go />} onPress={onPress} />;
  return (
    <>
      {!own && (
        <View>
          <Label>Zacznij teraz na siłowni</Label>
          <View style={styles.templates}>
            {[...data.templates.filter(({ items }) => items.length > 0).map(({ id, name, items }) => ({ id, name, detail: plPlural(items.reduce((sum, { sets_count }) => sum + sets_count, 0), "seria", "serie", "serii") })), { id: "", name: "Bez szablonu", detail: "pusty" }].map(({ id, name, detail }) => (
              <Press key={id} onPress={() => startGym({ template: data.templates.find((one) => one.id === id) ?? null })} containerStyle={styles.template}>
                <Card style={styles.templateCard}>
                  <Txt style={styles.templateName}>{name}</Txt>
                  <Txt variant="secondary" color={colors.secondary}>
                    {detail}
                  </Txt>
                </Card>
              </Press>
            ))}
          </View>
        </View>
      )}
      <View style={styles.after}>
        <Label>Już po treningu</Label>
        <CardList inset={66}>
          {!own && row("gym", "Zapisz siłownię", openPast)}
          {!own && row("run", "Zapisz bieg", () => openRun(null))}
          {row("other", own ? `Zapisz: ${own.name}` : "Zapisz inny sport", () => openActivity(null))}
        </CardList>
      </View>
      <CardList inset={66}>
        <Row
          title="Zaplanuj na później"
          leading={
            <View style={styles.plan}>
              <CalendarDays size={20} color={colors.greenDark} />
            </View>
          }
          trailing={<Go />}
          onPress={() => openPlan()}
        />
      </CardList>
    </>
  );
}

export const plannedParts = (id: number, item: SportItem, sport: Sport): SheetParts => ({ title: item.title, subtitle: whenText(item, sport), body: <Planned key={id} item={item} /> });

function Planned({ item }: { item: SportItem }) {
  const { data, sport, actions, close, openResult, openNext, openChange, remove, startGym } = useSport();
  const isGym = item.kind === "gym";
  const template = isGym ? data.templates.find(({ id }) => id === item.templateId) : null;
  const pace = plannedPace(item);
  const facts: [string, string][] = template
    ? template.items.map(({ exerciseName, sets_count, reps_text }) => [exerciseName, `${sets_count} × ${reps_text || "8–10"}`])
    : item.kind === "run"
      ? [...(item.distanceKm === null ? [] : [["Dystans", kmText(item.distanceKm)] as [string, string]]), ...(pace ? [["Tempo", `${formatPace(pace)} /km`] as [string, string]] : [])]
      : [];
  const icon = (Icon: typeof Pencil, color: string = colors.text) => <Icon size={20} color={color} />;
  return (
    <>
      {facts.length > 0 && (
        <CardList>
          {facts.map(([name, value], i) => (
            <View key={`${name}${i}`} style={styles.fact}>
              <Txt style={styles.grow}>{name}</Txt>
              <Txt color={colors.closeIcon} style={styles.factValue}>
                {value}
              </Txt>
            </View>
          ))}
        </CardList>
      )}
      <Button label={isGym ? "Zacznij teraz" : "Zapisz wynik"} onPress={() => (isGym ? startGym({ item }) : openResult(item))} />
      <CardList inset={48}>
        {isGym && <LinkRow key="after" label="Zapisz po treningu" isAction leading={icon(Check)} onPress={() => openResult(item)} />}
        <LinkRow key="move" label="Przenieś na inny dzień" isAction leading={icon(ArrowRight)} onPress={() => openNext(item, true)} />
        <LinkRow key="edit" label="Zmień trening" isAction leading={icon(Pencil)} onPress={() => openChange(item)} />
        <LinkRow key="skip" label="Pomiń" isAction leading={icon(Minus)} onPress={() => void actions.miss(item, null, sportStatus(item, sport.clock) === "planned", close)} />
        <LinkRow key="remove" label="Usuń z planu" isDanger leading={icon(Trash2, colors.danger)} onPress={() => remove([item], `Usunięto z planu: ${item.title}`) && close()} />
      </CardList>
    </>
  );
}

// `onlyMove`: without the choice to leave it as missed
export const nextParts = (id: number, item: SportItem, onlyMove: boolean, sport: Sport, onDone: () => void): SheetParts => ({
  title: onlyMove ? `Przenieś: ${item.title}` : `${item.title}: co dalej?`,
  subtitle: whenText(item, sport),
  body: <Next key={id} item={item} onlyMove={onlyMove} onDone={onDone} />,
});

function Next({ item, onlyMove, onDone }: { item: SportItem; onlyMove: boolean; onDone: () => void }) {
  const { sport, actions } = useSport();
  const { pickDay } = usePickers();
  const { clock } = sport;
  const days = Array.from({ length: 6 }, (_, i) => addDays(clock.today, i + 1))
    .filter((day) => day !== item.date || sportStatus(item, clock) === "missed")
    .map((day) => ({ day, others: sport.visible.filter((other) => other.date === day && other.key !== item.key && isAhead(sportStatus(other, clock))) }));
  const [isMove, setMove] = useState(true);
  const [day, setDay] = useState((days.find(({ others }) => others.length === 0) ?? days[0]).day);
  const [reason, setReason] = useState<SkipReason | null>(null);
  const { busy } = useBusy(item.key, day);
  const move = () => busy && void actions.move(item, day, freeTimes(busy, day, item.durationMin, clock).at(-1)?.startMin ?? item.startMin, onDone);
  return (
    <>
      {!onlyMove && (
        <Segments
          label="Co dalej"
          options={[
            { value: "move", label: "Przenieś" },
            { value: "leave", label: "Zostaw" },
          ]}
          value={isMove ? "move" : "leave"}
          onChange={(value) => setMove(value === "move")}
        />
      )}
      {isMove ? (
        <CardList>
          {days.map(({ day: date, others }) => (
            <ChoiceRow key={date} title={capital(dayWord(date, clock.today))} detail={others.length ? `masz już: ${others.map(({ title }) => title).join(", ")}` : "wolny dzień"} isOn={date === day} onPress={() => setDay(date)} />
          ))}
          <ValueRow key="other" label="Inny dzień" value={days.some(({ day: date }) => date === day) ? "Wybierz" : dayWord(day, clock.today)} isOpen={false} onPress={() => pickDay(day, setDay, { from: clock.today })} />
        </CardList>
      ) : (
        <View>
          <Label>Co się stało?</Label>
          <Chips label="Powód">
            {(Object.entries(SKIP_REASONS) as [SkipReason, string][]).map(([value, label]) => (
              <Chip key={value} role="radio" isWhite label={label} isOn={value === reason} onPress={() => setReason(value === reason ? null : value)} />
            ))}
          </Chips>
          <View style={styles.reason}>
            <Note>Nie musisz podawać powodu. Trening nie policzy się do celu.</Note>
          </View>
        </View>
      )}
      <Button label={isMove ? `Przenieś na ${dayWord(day, clock.today)}` : "Zostaw jako niezrobiony"} disabled={isMove && !busy} onPress={() => (isMove ? move() : void actions.miss(item, reason, false, onDone))} />
    </>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  templates: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  template: { flexGrow: 1, flexBasis: "45%" },
  templateCard: { borderRadius: 22, paddingVertical: 14, paddingHorizontal: 16 },
  templateName: { fontFamily: fonts.semibold, fontSize: 17, lineHeight: 22 },
  after: { paddingTop: 8 },
  plan: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "#e4efe6" },
  fact: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 9 },
  factValue: { fontFamily: fonts.medium, fontVariant: ["tabular-nums"] },
  reason: { paddingTop: 12 },
});
