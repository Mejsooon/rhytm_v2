import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { Card, Dot, Row } from "~/components/card";
import { SectionHead } from "~/components/section-head";
import { Txt } from "~/components/text";
import { Numbers } from "~/screens/habits";
import { StepRow } from "~/screens/settings/rows";
import { colors, fonts } from "~/theme";

import { BOOKS } from "./look";
import { booksText, withoutGenre, yearOf } from "./model";
import { LearnPage } from "./page";
import { useLearn } from "./provider";
import { Scrub } from "./scrub";
import { Shelf } from "./shelf";

const SHELF = 130;
const CHART = 72;
const MAX_GOAL = 60;

export function YearScreen() {
  const { data, setBookGoal, openGenres, openFill } = useLearn();
  const [picked, setPicked] = useState<number | null>(null);
  const { year, head, shelf, expected, pace, about, numbers, months, monthsAbout, genres } = yearOf(data, picked);
  const unsorted = withoutGenre(data).length;
  const goal = data.bookGoal;
  return (
    <LearnPage title={`Rok ${year}`} lead="książki przeczytane od stycznia">
      <Card style={styles.card}>
        <View accessibilityLiveRegion="polite">
          <Txt numberOfLines={1} style={[styles.count, head.isBook && styles.book]}>
            {head.title}
          </Txt>
          <Txt color={colors.secondary} style={styles.note}>
            {head.note}
          </Txt>
        </View>
        <Scrub count={shelf.length} picked={picked} about={about} text={`${head.title}, ${head.note}`} testId="learn-shelf" style={styles.shelf} onPick={setPicked}>
          <Shelf books={shelf} picked={picked} height={SHELF} />
          <View pointerEvents="none" style={[styles.expected, { left: `${expected * 100}%` }]} />
        </Scrub>
        <View style={styles.pace}>
          <View style={styles.mark} />
          <Txt variant="secondary" color={pace.color} style={styles.strong}>
            {pace.text}
          </Txt>
        </View>
      </Card>
      <Card style={styles.goal}>
        <StepRow
          title="Cel na rok"
          value={String(goal)}
          canLess={goal > 1}
          canMore={goal < MAX_GOAL}
          onLess={() => {
            setPicked(null);
            setBookGoal(goal - 1);
          }}
          onMore={() => setBookGoal(goal + 1)}
        />
      </Card>
      <Card style={styles.numbers}>
        <Numbers cells={numbers} />
      </Card>
      <SectionHead title="Miesiące" />
      <Card style={styles.months}>
        <View accessible accessibilityRole="image" accessibilityLabel={monthsAbout}>
          <View style={styles.chart}>
            {months.map(({ part, isAhead }, i) => (
              <View key={i} style={[styles.month, { height: Math.max(4, part * CHART), backgroundColor: part > 0 ? BOOKS : isAhead ? "#eeeeed" : "#d8d8da" }]} />
            ))}
          </View>
          <View style={styles.letters}>
            {months.map(({ letter, isNow }, i) => (
              <Txt key={i} variant="caption" color={isNow ? colors.now : colors.secondary} style={[styles.letter, isNow && styles.now]}>
                {letter}
              </Txt>
            ))}
          </View>
        </View>
      </Card>
      <SectionHead title="Gatunki" link="Edytuj" linkLabel="Edytuj gatunki" onLink={openGenres} />
      {genres.length > 0 && (
        <Card style={styles.genres}>
          <View style={styles.stack} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
            {genres.map(({ id, color, count }) => (
              <View key={id} style={[styles.part, { flexGrow: count, backgroundColor: color }]} />
            ))}
          </View>
          {genres.map(({ id, name, color, count, percent }) => (
            <View key={id} accessible style={styles.genre}>
              <Dot color={color} />
              <Txt style={styles.grow}>{name}</Txt>
              <Txt style={styles.genreCount}>{count}</Txt>
              <Txt variant="secondary" color={colors.secondary} style={styles.percent}>
                {percent}
              </Txt>
            </View>
          ))}
        </Card>
      )}
      {unsorted > 0 && (
        <Card style={genres.length > 0 && styles.unsorted}>
          <Row
            isPlain
            title={`Bez gatunku: ${booksText(unsorted)}`}
            accessibilityLabel={`Bez gatunku: ${booksText(unsorted)}. Uzupełnij`}
            trailing={
              <Txt color={colors.link} style={styles.link}>
                Uzupełnij
              </Txt>
            }
            onPress={openFill}
          />
        </Card>
      )}
    </LearnPage>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  strong: { fontFamily: fonts.semibold },
  card: { paddingTop: 18, paddingHorizontal: 16, paddingBottom: 16, borderRadius: 28 },
  count: { fontFamily: fonts.bold, fontSize: 38, lineHeight: 42, letterSpacing: -1.29 },
  book: { fontSize: 24, letterSpacing: -0.82 },
  note: { fontSize: 15, lineHeight: 20 },
  shelf: { marginTop: 18 },
  expected: { position: "absolute", top: -4, bottom: 3, width: 2, borderRadius: 1, backgroundColor: colors.now },
  pace: { flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 12 },
  mark: { width: 2, height: 14, borderRadius: 1, backgroundColor: colors.now },
  goal: { marginTop: 12 },
  numbers: { marginTop: 12, overflow: "hidden" },
  months: { padding: 16 },
  chart: { height: CHART, flexDirection: "row", alignItems: "flex-end", gap: 7 },
  month: { flex: 1, borderRadius: 5 },
  letters: { flexDirection: "row", gap: 7, paddingTop: 6 },
  letter: { flex: 1, textAlign: "center" },
  now: { fontFamily: fonts.bold },
  genres: { paddingTop: 16, paddingBottom: 6 },
  stack: { height: 12, flexDirection: "row", gap: 2, borderRadius: 6, overflow: "hidden", marginHorizontal: 16, marginBottom: 8 },
  part: { flexBasis: 0, minWidth: 3 },
  genre: { minHeight: 40, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16 },
  genreCount: { fontFamily: fonts.semibold, fontVariant: ["tabular-nums"] },
  percent: { width: 38, textAlign: "right" },
  unsorted: { marginTop: 12 },
  link: { fontFamily: fonts.medium },
});
