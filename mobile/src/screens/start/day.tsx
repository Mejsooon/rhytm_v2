import { randomUUID } from "expo-crypto";
import CalendarDays from "lucide-react-native/icons/calendar";
import Plus from "lucide-react-native/icons/plus";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { GestureDetector, ScrollView } from "react-native-gesture-handler";
import Animated, { useAnimatedRef } from "react-native-reanimated";

import { type DraftBlock, firstFree, hhmm, lengthLabel, MAX_BLOCKS, nearestFree, NEEDED_BLOCKS, type Suggestion, suggestions } from "@/features/onboarding/model";

import { Button } from "~/components/button";
import { Card } from "~/components/card";
import { Press } from "~/components/press";
import { Sheet } from "~/components/sheet";
import { Txt } from "~/components/text";
import { useToast } from "~/components/toast";
import { mix, WHITE } from "~/screens/calendar/look";
import { colors, fonts, GUTTER } from "~/theme";

import { Axis, pastelOf, useAxisDrag, yOf } from "./axis";
import { EditBlock, ENOUGH, FromCalendar, OwnBlock } from "./day-sheets";
import { Heading, type StepProps, useBottomSpace, useTopSpace } from "./parts";

type Shown = { kind: "own" } | { kind: "calendar" } | { kind: "block"; block: DraftBlock };

export function DayStep({ draft, onChange, isReady, isBusy, onNext, nowMin, isTomorrow }: StepProps & { nowMin: number; isTomorrow: boolean }) {
  const top = useTopSpace();
  const bottom = useBottomSpace();
  const toast = useToast();
  const axis = useAnimatedRef<Animated.ScrollView>();
  const [newId, setNewId] = useState<string | null>(null);
  // The content stays while the sheet slides away
  const [sheet, setSheet] = useState<{ id: number; isOpen: boolean; shown: Shown }>({ id: 0, isOpen: false, shown: { kind: "own" } });
  const show = (shown: Shown) => setSheet(({ id }) => ({ id: id + 1, isOpen: true, shown }));
  const close = () => setSheet((now) => ({ ...now, isOpen: false }));

  const { blocks } = draft;
  const min = firstFree(isTomorrow ? null : nowMin);
  const save = (next: DraftBlock[]) => onChange({ ...draft, blocks: [...next].sort((a, b) => a.start - b.start) });
  const add = (block: Omit<DraftBlock, "id">) => {
    const id = randomUUID();
    save([...blocks, { ...block, id }]);
    setNewId(id);
  };

  const drag = useAxisDrag(axis, min, ({ id, title, category, duration }, at) => {
    const other = blocks.find((b) => b.id !== id && at < b.end && at + duration > b.start);
    if (other) return toast(`O ${hhmm(other.start)} masz już: ${other.title}.`);
    if (id !== null) return save(blocks.map((b) => (b.id === id ? { ...b, start: at, end: at + duration } : b)));
    if (blocks.length >= MAX_BLOCKS) return toast(ENOUGH);
    add({ title, category, start: at, end: at + duration });
  }, (id) => {
    const block = blocks.find((b) => b.id === id);
    if (block) show({ kind: "block", block });
  });
  const insert = ({ title, category, duration, at }: Suggestion) => {
    if (blocks.length >= MAX_BLOCKS) return toast(ENOUGH);
    const start = nearestFree(blocks, at, duration, min);
    if (start === null) return toast(`Nie ma już miejsca na ${lengthLabel(duration)}.`);
    add({ title, category, start, end: start + duration });
    axis.current?.scrollTo({ y: Math.max(0, yOf(start) - 150), animated: true });
  };

  const shelf = suggestions(draft.goals, draft.sports, blocks);
  const missing = NEEDED_BLOCKS - blocks.length;
  const { dragged } = drag;
  const { shown } = sheet;
  return (
    <>
      {/* It scrolls only when large text leaves too little of the axis */}
      <ScrollView bounces={false} showsVerticalScrollIndicator={false} contentContainerStyle={[styles.step, { paddingTop: top, paddingBottom: bottom }]}>
        <Heading title={isTomorrow ? "Ułóż swoje jutro" : "Ułóż swój dzień"}>Stuknij albo przeciągnij coś z dołu na oś.</Heading>
        <View style={styles.ways}>
          <Press onPress={() => show({ kind: "own" })} style={styles.way}>
            <Plus size={18} color={colors.text} strokeWidth={2.25} />
            <Txt style={styles.wayText}>Własny blok</Txt>
          </Press>
          <Press onPress={() => show({ kind: "calendar" })} style={styles.way}>
            <CalendarDays size={17} color={colors.text} />
            <Txt style={styles.wayText}>
              Z kalendarza <Txt color={colors.secondary} style={styles.soon}>wkrótce</Txt>
            </Txt>
          </Press>
        </View>
        <Card style={styles.card}>
          <Axis axis={axis} drag={drag} blocks={blocks} newId={newId} nowMin={isTomorrow ? null : nowMin} onOpen={(block) => show({ kind: "block", block })} />
          {blocks.length === 0 && !dragged && (
            <View pointerEvents="none" style={styles.empty}>
              <Txt variant="bodyStrong">Tu powstanie Twój plan</Txt>
              <Txt variant="secondary" color={colors.secondary}>
                Zacznij od czegoś, co i tak zrobisz.
              </Txt>
            </View>
          )}
        </Card>
        <Txt accessibilityRole="header" style={styles.shelfTitle}>
          Pod Twoje cele
        </Txt>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.shelf} contentContainerStyle={styles.cards}>
          {shelf.map((suggestion) => {
            const { title, category, duration } = suggestion;
            return (
              <GestureDetector key={title} gesture={drag.gestureOf({ id: null, title, category, duration }, null)}>
                <View collapsable={false}>
                  <Press accessibilityLabel={`Dodaj: ${title}, ${lengthLabel(duration)}`} onPress={() => insert(suggestion)} style={styles.suggestion}>
                    <View style={[styles.bar, { backgroundColor: pastelOf(category) }]} />
                    <View>
                      <Txt style={styles.name}>{title}</Txt>
                      <Txt variant="caption" color={colors.secondary}>
                        {lengthLabel(duration)}
                      </Txt>
                    </View>
                  </Press>
                </View>
              </GestureDetector>
            );
          })}
          {shelf.length === 0 && (
            <Txt variant="secondary" color={colors.secondary} style={styles.done}>
              Wszystko jest już w planie.
            </Txt>
          )}
        </ScrollView>
        <Button isLarge label={missing <= 0 ? "Dalej" : missing === 1 ? "Jeszcze 1 blok" : "Ułóż 2 bloki"} disabled={!isReady || isBusy} onPress={onNext} />
      </ScrollView>
      {dragged && dragged.id === null && dragged.at === null && (
        <Animated.View pointerEvents="none" style={[styles.finger, drag.chip]}>
          <View style={[styles.carried, { backgroundColor: mix(pastelOf(dragged.category), WHITE, 0.55) }]}>
            <Txt numberOfLines={1} style={styles.carriedText}>
              {dragged.title}
            </Txt>
          </View>
        </Animated.View>
      )}
      <Sheet open={sheet.isOpen} onClose={close} title={shown.kind === "own" ? "Własny blok" : shown.kind === "calendar" ? "Wczytaj z kalendarza" : shown.block.title}>
        {shown.kind === "own" ? (
          <OwnBlock
            key={sheet.id}
            blocks={blocks}
            min={min}
            onAdd={(block) => {
              close();
              add(block);
            }}
          />
        ) : shown.kind === "calendar" ? (
          <FromCalendar />
        ) : (
          <EditBlock
            key={sheet.id}
            block={shown.block}
            blocks={blocks}
            min={min}
            onSave={(changed) => {
              close();
              save(blocks.map((b) => (b.id === changed.id ? changed : b)));
            }}
            onRemove={() => {
              close();
              save(blocks.filter((b) => b.id !== shown.block.id));
            }}
          />
        )}
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  step: { flexGrow: 1, paddingHorizontal: GUTTER },
  ways: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingTop: 14, paddingBottom: 12 },
  way: { minHeight: 44, borderRadius: 22, flexDirection: "row", alignItems: "center", gap: 7, paddingLeft: 13, paddingRight: 16, backgroundColor: "#e9e9e8" },
  wayText: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 20 },
  soon: { fontSize: 15, lineHeight: 20 },
  card: { flex: 1, minHeight: 220, overflow: "hidden" },
  empty: { position: "absolute", left: 74, right: 16, top: "40%", alignItems: "center", gap: 4 },
  shelfTitle: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 19, paddingTop: 14, paddingHorizontal: 4, paddingBottom: 6 },
  shelf: { flexGrow: 0, marginHorizontal: -GUTTER },
  cards: { gap: 8, paddingHorizontal: GUTTER, paddingTop: 2, paddingBottom: 14 },
  suggestion: { minHeight: 52, borderRadius: 18, backgroundColor: colors.card, boxShadow: "0 0 0 0.5px rgba(24,24,27,0.08), 0 1px 3px rgba(24,24,27,0.08)", flexDirection: "row", alignItems: "center", gap: 10, paddingLeft: 12, paddingRight: 16 },
  bar: { width: 6, height: 28, borderRadius: 3 },
  name: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 18 },
  done: { minHeight: 52, lineHeight: 52, paddingLeft: 4 },
  finger: { position: "absolute", left: 0, top: 0, zIndex: 9 },
  carried: { height: 46, borderRadius: 14, paddingHorizontal: 16, justifyContent: "center", boxShadow: "0 14px 34px rgba(24,24,27,0.28)", transform: [{ translateX: "-50%" }, { translateY: "-120%" }, { rotate: "-1.5deg" }] },
  carriedText: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20 },
});
