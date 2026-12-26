import BedDouble from "lucide-react-native/icons/bed-double";
import MapPin from "lucide-react-native/icons/map-pin";
import { Fragment, useEffect, useEffectEvent } from "react";
import { StyleSheet, View } from "react-native";

import { TRIP_COLORS } from "@/features/travel/model";
import type { EditTripInput, NewTripInput } from "@/features/travel/schemas";

import { run } from "~/auth/session";
import { Card, CardList, Row } from "~/components/card";
import { CheckMark, Chip, ChipLine, Chips } from "~/components/choices";
import { Field } from "~/components/field";
import { useFold } from "~/components/form-rows";
import { Press } from "~/components/press";
import type { SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { Toggle } from "~/components/toggle";
import { DeleteButton, Form, Go } from "~/screens/learn/look";
import { InputRow, StepRow } from "~/screens/settings/rows";
import { Label } from "~/screens/projects/look";
import { BigField } from "~/screens/sport/look";
import { clockText, joined } from "~/screens/today/words";
import { colors } from "~/theme";
import { useLatest } from "~/utils/use-latest";

import { calendarNote, cityText, createdText, cutPoints, cutText, hasOtherTemplate, lastEnd, moneyNote, perNight, readTrip, skipsOf, type Stay, suggestions, termNote, toggleKeep, type TripDraft, withCity, withStart, withTitle } from "./form-model";
import { DayRow, Line } from "./look";
import { plain, pointsText, shortDay, TEMPLATE_NAMES, templateName } from "./model";
import { useTravel } from "./provider";

type Props = { draft: TripDraft; change: (next: Partial<TripDraft>) => void; onStay: () => void; onSave: (input: NewTripInput, edited: EditTripInput, text: string) => void; onDelete: () => void };
export const tripParts = (props: Props): SheetParts => ({ title: props.draft.edit ? "Zmień wyjazd" : "Nowy wyjazd", subtitle: props.draft.edit ? undefined : "Plan, rezerwacje i lista rzeczy w jednym miejscu.", isTall: "fit", body: <TripForm {...props} /> });

const LOOKUP_MS = 700;

function TripForm({ draft, change, onStay, onSave, onDelete }: Props) {
  const { data } = useTravel();
  const { open, setOpen, toggle } = useFold();
  const { edit, title, country, city, code, start, end, people, budgetText, template, color, inCalendar, inMoney, stay, canDrop, oneOff, keep } = draft;
  const { currency, clock } = data;
  const { problem, input, edited } = readTrip(draft, data);
  const latest = useLatest(draft);

  // The place is looked up once the typing stops: the first by the name with the country, then by the name alone
  const look = useEffectEvent(async () => {
    const isStill = () => latest().title === title && latest().city === undefined;
    for (const query of [country && `${title}, ${country}`, title]) {
      if (!query) continue;
      const answer = await run("lookupCity", query);
      if (!isStill() || !answer.ok || !("result" in answer)) return;
      if (answer.result) return change(withCity(latest(), answer.result));
    }
    if (isStill()) change({ city: null });
  });
  useEffect(() => {
    if (city !== undefined || title.trim().length < 3) return;
    const timer = setTimeout(() => void look(), LOOKUP_MS);
    return () => clearTimeout(timer);
  }, [title, city]);

  const offers = suggestions(title);
  const skips = inCalendar || edit ? skipsOf(draft, data) : null;
  const cut = cutPoints(draft);
  const shownColor = TRIP_COLORS.find(({ value }) => value === color)?.label.toLowerCase();
  const night = perNight(draft, currency);
  return (
    <Form problem={problem} label={edit ? "Zapisz zmiany" : "Dodaj wyjazd"} onSave={() => onSave(input, edited, createdText(input, draft, data))}>
      <Field isTitle label="Cel wyjazdu" placeholder="Dokąd?" value={title} onChange={(text) => change(withTitle(draft, text))} maxLength={60} returnKeyType="done" />
      {offers.length > 0 && (
        <Chips label="Podpowiedzi">
          {offers.map((name) => (
            <Chip key={name} isWhite label={name} onPress={() => change(withTitle(draft, name))} />
          ))}
        </Chips>
      )}
      {city && <Line>{cityText(draft, data.home)}</Line>}
      {city === null && title.trim().length > 2 && <Line>Nie znamy tego miejsca, więc nie będzie go na mapie.</Line>}
      <CardList>
        <DayRow
          label="Wyjazd"
          value={start}
          isOpen={open === "start"}
          onToggle={toggle("start")}
          onChange={(day) => {
            change(withStart(draft, day));
            if (!end) setOpen("end");
          }}
        />
        <DayRow label="Powrót" value={end} from={start ?? undefined} to={start ? lastEnd(start) : undefined} isOpen={open === "end"} onToggle={toggle("end")} onChange={(day) => change({ end: day })} />
      </CardList>
      {start && end && <Line>{termNote(draft)}</Line>}
      <CardList>
        <Row isPlain leading={<BedDouble size={20} color={colors.secondary} />} title="Nocleg" detail={joined(stay.title, stay.address) || "od niego policzymy odległości"} trailing={<Go />} onPress={onStay} />
      </CardList>
      {cut.length > 0 && (
        <Card style={styles.cut}>
          <Txt color="#8a3f16" style={styles.cutText}>
            {cutText(cut)}
          </Txt>
          <Press accessibilityRole="checkbox" accessibilityState={{ checked: canDrop }} onPress={() => change({ canDrop: !canDrop })} style={styles.skip}>
            <CheckMark isOn={canDrop} />
            <Txt>{`Usuń ${pointsText(cut.length)}`}</Txt>
          </Press>
        </Card>
      )}
      {inCalendar &&
        skips?.oneOff.map((block) => {
          const pick = (action?: "move" | "delete") => () => {
            const { [block.id]: _, ...others } = oneOff;
            change({ oneOff: action ? { ...others, [block.id]: action } : others });
          };
          return (
            <Fragment key={block.id}>
              <CardList>
                <Row title={`${block.title}, ${shortDay(block.date, "")}, ${clockText(block.startMin, clock)}`} detail="wypada w czasie wyjazdu" />
              </CardList>
              <Chips label={block.title}>
                <Chip role="radio" isWhite label="Zostaw" isOn={!oneOff[block.id]} onPress={pick()} />
                <Chip role="radio" isWhite label={`Przenieś na ${dayAfter(end!)}`} isOn={oneOff[block.id] === "move"} onPress={pick("move")} />
                <Chip role="radio" isWhite label="Usuń" isOn={oneOff[block.id] === "delete"} onPress={pick("delete")} />
              </Chips>
            </Fragment>
          );
        })}
      <CardList>
        <StepRow title="Osoby" value={String(people)} canLess={people > 1} canMore={people < 20} onLess={() => change({ people: people - 1 })} onMore={() => change({ people: people + 1 })} />
      </CardList>
      <BigField label="Budżet w złotych" placeholder="np. 3000" keyboardType="decimal-pad" value={budgetText} onChange={(text) => change({ budgetText: text })} maxLength={12} />
      {night !== "" && <Line>{night}</Line>}
      <Label>Lista rzeczy</Label>
      <ChipLine label="Lista rzeczy">
        {TEMPLATE_NAMES.map((name) => (
          <Chip key={name} role="radio" isWhite label={templateName(name)} isOn={template === name} onPress={() => change({ template: name })} />
        ))}
        <Chip role="radio" isWhite label="Bez listy" isOn={template === null} onPress={() => change({ template: null })} />
      </ChipLine>
      {hasOtherTemplate(draft) && <Line>Z obecnej listy zostaną rzeczy własne i odhaczone, reszta zniknie.</Line>}
      <CardList>
        <Toggle inCard label="W Kalendarzu" detail={calendarNote(draft)} isOn={inCalendar} onChange={(isOn) => change({ inCalendar: isOn })} />
        {skips && skips.names.length > 0 && (
          <Fold title={skips.title} detail={skips.note} isOpen={open === "skips"} onToggle={toggle("skips")}>
            {skips.names.map(({ name, when, kept, todo }) => (
              <Press key={name} accessibilityRole="checkbox" accessibilityLabel={joined(name, when)} accessibilityState={{ checked: kept }} onPress={() => change({ keep: toggleKeep(keep, name) })} style={styles.skip}>
                <CheckMark isOn={kept} />
                <View style={styles.grow}>
                  <Txt>{plain(name)}</Txt>
                  <Txt variant="secondary" color={todo && !kept ? colors.now : colors.secondary}>
                    {joined(when, todo > 0 && !kept && `${todo === 1 ? "1 zadanie" : `${todo} ${todo < 5 ? "zadania" : "zadań"}`} do zrobienia`)}
                  </Txt>
                </View>
              </Press>
            ))}
            <Txt variant="secondary" color={colors.secondary} style={styles.about}>
              Zaznaczone zostają w planie. Reszta znika na czas wyjazdu i nie liczy się do statystyk. Zapamiętamy wybór na następny wyjazd. Nawyki zostają zawsze.
            </Txt>
          </Fold>
        )}
        <Toggle inCard label="W Pieniądzach" detail={moneyNote(draft, currency)} isOn={inMoney} onChange={(isOn) => change({ inMoney: isOn })} />
      </CardList>
      <CardList>
        <Fold title="Kraj, trasa i kolor" detail={joined(country, code && `${data.home.code} → ${code.toUpperCase()}`, shownColor)} color={color} isOpen={open === "more"} onToggle={toggle("more")}>
          <InputRow isBare title="Kraj" placeholder="np. Portugalia" value={country} check={() => null} onChange={(text) => change({ country: text })} maxLength={60} />
          <InputRow isBare title={`Trasa ${data.home.code} →`} placeholder="np. LIS" autoCapitalize="characters" value={code} check={() => null} onChange={(text) => change({ code: text })} maxLength={4} />
          <View accessibilityRole="radiogroup" accessibilityLabel="Kolor" style={styles.colors}>
            {TRIP_COLORS.map(({ value, label }) => (
              <Press key={value} accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked: value === color }} onPress={() => change({ color: value })} style={styles.colorBox}>
                <View style={[styles.color, { backgroundColor: value }, value === color && styles.colorOn]} />
              </Press>
            ))}
          </View>
        </Fold>
      </CardList>
      {edit && <DeleteButton label="Usuń wyjazd" onPress={onDelete} />}
    </Form>
  );
}
const dayAfter = (day: string) => {
  const next = new Date(`${day}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return `${next.toISOString().slice(8, 10)}.${next.toISOString().slice(5, 7)}`;
};

const Fold = ({ title, detail, color, isOpen, onToggle, children }: { title: string; detail: string; color?: string; isOpen: boolean; onToggle: () => void; children: React.ReactNode }) => (
  <>
    <Row isPlain title={title} detail={detail} accessibilityState={{ expanded: isOpen }} onPress={onToggle} trailing={
        <>
          {color && <View style={[styles.sample, { backgroundColor: color }]} />}
          <View style={isOpen && styles.turned}>
            <Go />
          </View>
        </>
      } />
    {isOpen && children}
  </>
);

type StayProps = { draft: Stay; trip: TripDraft; label: string; change: (next: Partial<Stay>) => void; onPlace: () => void; onSave: () => void; onRemove: () => void };
export const stayParts = (props: StayProps): SheetParts => ({ title: "Nocleg", subtitle: props.trip.title.trim() || undefined, isTall: "fit", body: <StayForm {...props} /> });
function StayForm({ draft: { title, address, at }, trip, label, change, onPlace, onSave, onRemove }: StayProps) {
  return (
    <Form problem={title.trim() ? "" : "Wpisz nazwę noclegu"} label={label} onSave={onSave}>
      <Field isTitle label="Nazwa noclegu" placeholder="np. Casa Alfama" value={title} onChange={(text) => change({ title: text })} maxLength={120} returnKeyType="done" />
      <Field label="Adres" placeholder="Adres, np. ulica i dzielnica" value={address} onChange={(text) => change({ address: text })} maxLength={200} returnKeyType="done" />
      <CardList>
        <Row isPlain leading={<MapPin size={20} color={colors.secondary} />} title="Miejsce na mapie" detail={at ? address || title : "bez niego nie policzymy odległości"} trailing={<Go />} onPress={onPlace} />
      </CardList>
      <Line>Od noclegu liczymy odległości w planie dni i w wyborze miejsc.</Line>
      {trip.stay.title !== "" && <DeleteButton label="Usuń nocleg" onPress={onRemove} />}
    </Form>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  cut: { overflow: "hidden" },
  cutText: { paddingHorizontal: 16, paddingVertical: 10, backgroundColor: "#fcefe8" },
  sample: { width: 14, height: 14, borderRadius: 7 },
  skip: { minHeight: 54, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 6 },
  about: { paddingHorizontal: 16, paddingTop: 6, paddingBottom: 14 },
  turned: { transform: [{ rotate: "90deg" }] },
  colors: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 10, paddingVertical: 10 },
  colorBox: { width: 48, height: 48, alignItems: "center", justifyContent: "center" },
  color: { width: 32, height: 32, borderRadius: 16 },
  colorOn: { boxShadow: `0 0 0 2.5px ${colors.sheet}, 0 0 0 5px ${colors.text}` },
});
