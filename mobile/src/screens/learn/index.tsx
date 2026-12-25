import Award from "lucide-react-native/icons/award";
import BookOpen from "lucide-react-native/icons/book-open";
import Check from "lucide-react-native/icons/check";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import GraduationCap from "lucide-react-native/icons/graduation-cap";
import Plus from "lucide-react-native/icons/plus";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";

import type { Book, Course } from "@/features/learn/model";

import { Button } from "~/components/button";
import { Card, CardList, Row } from "~/components/card";
import { Place } from "~/components/place";
import { Press } from "~/components/press";
import { BackPill, RoundButtons } from "~/components/round-buttons";
import { SectionHead } from "~/components/section-head";
import { Txt } from "~/components/text";
import { colors, fonts, GUTTER } from "~/theme";

import { Bar, BOOKS, CourseTile, Cover, Go, LinkRow, NextLesson } from "./look";
import { bookText, certificates, courseText, deadlineRows, isEmpty, weekText, yearOf } from "./model";
import { useLearn } from "./provider";
import { Shelf } from "./shelf";
import { AddBook, AddCourse, GoalStepper } from "./small-sheets";
import { WeekCard } from "./week-card";

const FIRST_DEADLINES = 3;

export function LearnScreen() {
  const { data, openAdd, openBook } = useLearn();
  const router = useRouter();
  // From another module: a new book
  const { add, link } = useLocalSearchParams<{ add?: string; link?: string }>();
  const opened = useRef<string | null>(null);
  const openLinked = useEffectEvent(() => {
    if (!link || opened.current === link) return;
    opened.current = link;
    if (add) openBook(null);
  });
  useEffect(() => openLinked(), [link]);
  return (
    <Place
      title="Nauka"
      lead={weekText(data)}
      left={<BackPill label="Moduły" accessibilityLabel="Wróć do modułów" onPress={() => router.dismissTo("/moduly")} />}
      right={<RoundButtons actions={[{ Icon: Plus, label: "Dodaj", onPress: openAdd }]} />}
    >
      {isEmpty(data) ? <Empty /> : <Learning />}
    </Place>
  );
}

function Learning() {
  const { data, openTerm, openCertificates } = useLearn();
  const router = useRouter();
  const [hasAll, setAll] = useState(false);
  const active = data.courses.filter(({ status }) => status === "active");
  const reading = data.books.filter(({ status }) => status === "now");
  const deadlines = deadlineRows(data);
  const isLong = deadlines.length > FIRST_DEADLINES && !hasAll;
  const { year, count, pace, shelf } = yearOf(data);
  const finished = certificates(data).length;
  const openCourse = (id: string) => router.push({ pathname: "/moduly/nauka/kurs/[id]", params: { id } });
  return (
    <>
      <WeekCard />
      {active.length > 0 ? (
        <>
          <SectionHead title="Dalej w kursach" />
          <Carousel courses={active} onOpen={openCourse} />
        </>
      ) : (
        data.courses.length > 0 && (
          <>
            <SectionHead title="Kursy" />
            <Card>
              <Row title="Nic w trakcie" detail="zacznij jeden z planowanych" trailing={<Go />} onPress={() => router.push({ pathname: "/moduly/nauka/kursy", params: { status: "plan" } })} />
            </Card>
          </>
        )
      )}
      {reading.length > 0 && (
        <>
          <SectionHead title="Czytam teraz" />
          <CardList inset={72}>
            {reading.map((book) => (
              <ReadingRow key={book.id} book={book} onOpen={() => router.push({ pathname: "/moduly/nauka/ksiazka/[id]", params: { id: book.id } })} />
            ))}
          </CardList>
        </>
      )}
      {deadlines.length > 0 && (
        <>
          <SectionHead title="Terminy" link="Dodaj" linkLabel="Dodaj termin" onLink={() => openTerm(null)} />
          <CardList inset={70}>
            {(isLong ? deadlines.slice(0, FIRST_DEADLINES) : deadlines).map(({ id, course, date, title, detail, when, isSoon, color }) => (
              <Row
                key={id}
                title={title}
                detail={detail}
                leading={<DateTile day={date} isSoon={isSoon} />}
                trailing={
                  <Txt variant="secondary" color={color} style={isSoon && styles.strong}>
                    {when}
                  </Txt>
                }
                onPress={() => openCourse(course.id)}
              />
            ))}
            {isLong && <LinkRow label={`Pokaż wszystkie ${deadlines.length}`} onPress={() => setAll(true)} />}
          </CardList>
        </>
      )}
      {data.books.length > 0 && (
        <>
          <SectionHead title={`Książki w ${year}`} />
          <Card>
            <Press accessibilityLabel={`Książki w ${year}: ${count}. ${pace.text}`} onPress={() => router.push("/moduly/nauka/rok")} style={styles.year}>
              <View style={styles.yearHead}>
                <Txt style={styles.count}>{count}</Txt>
                <Txt color={pace.color} style={[styles.grow, styles.pace]}>
                  {pace.text}
                </Txt>
                <ChevronRight size={18} color={colors.chevron} />
              </View>
              <Shelf books={shelf} picked={null} height={72} isPlain />
            </Press>
          </Card>
        </>
      )}
      <SectionHead title="Biblioteka" />
      <CardList inset={50}>
        <LibraryRow Icon={GraduationCap} title="Kursy" count={data.courses.length} onPress={() => router.push("/moduly/nauka/kursy")} />
        <LibraryRow Icon={BookOpen} title="Książki" count={data.books.length} onPress={() => router.push("/moduly/nauka/ksiazki")} />
        {finished > 0 && <LibraryRow Icon={Award} title="Certyfikaty" count={finished} onPress={openCertificates} />}
      </CardList>
    </>
  );
}

const CARD = 326;
const GAP = 10;
function Carousel({ courses, onOpen }: { courses: Course[]; onOpen: (id: string) => void }) {
  const { data, actions } = useLearn();
  const { width } = useWindowDimensions();
  const full = width - 2 * GUTTER;
  const card = courses.length === 1 ? full : Math.min(CARD, full);
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} decelerationRate="fast" snapToInterval={card + GAP} style={styles.carousel} contentContainerStyle={styles.carouselBody}>
      {courses.map((course) => {
        const { source, step, next, when, part, progress } = courseText(course, data);
        return (
          <Card key={course.id} style={[styles.course, { width: card }]}>
            <Row title={course.title} detail={source} accessibilityLabel={`Otwórz kurs: ${course.title}`} leading={<CourseTile course={course} />} onPress={() => onOpen(course.id)} />
            <View style={styles.lesson}>
              <NextLesson step={step} name={next} when={when} />
            </View>
            <View style={styles.progress}>
              <Bar part={part} color="#7b93d6" style={styles.grow} />
              <Txt variant="secondary" color={colors.secondary} style={styles.numbers}>
                {progress}
              </Txt>
            </View>
            <View style={styles.done}>
              <Button kind="quiet" Icon={Check} label="Ukończ lekcję" accessibilityLabel={`Ukończ lekcję ${course.done + 1}: ${course.title}`} onPress={() => void actions.setProgress(course, course.done + 1)} />
            </View>
          </Card>
        );
      })}
    </ScrollView>
  );
}

function ReadingRow({ book, onOpen }: { book: Book; onOpen: () => void }) {
  const { openPage } = useLearn();
  const { about, part, left, page, ofPages } = bookText(book);
  return (
    <View style={styles.row}>
      <Press accessibilityLabel={about} onPress={onOpen} containerStyle={styles.grow} style={styles.reading}>
        <Cover book={book} size="small" />
        <View style={styles.grow}>
          <Txt variant="bodyStrong">{book.title}</Txt>
          <Bar part={part} color={BOOKS} style={styles.bookBar} />
          <Txt variant="secondary" color={colors.secondary}>
            {left}
          </Txt>
        </View>
      </Press>
      <Press accessibilityLabel={`Zmień stronę: ${book.title}`} onPress={() => openPage(book)} style={styles.page}>
        <Txt style={styles.pageNumber}>{page}</Txt>
        <Txt variant="caption" color={colors.secondary} style={styles.pageOf}>
          {ofPages}
        </Txt>
      </Press>
    </View>
  );
}

const MONTHS = ["sty", "lut", "mar", "kwi", "maj", "cze", "lip", "sie", "wrz", "paź", "lis", "gru"];
const DateTile = ({ day, isSoon }: { day: string; isSoon: boolean }) => (
  <View style={[styles.date, isSoon && styles.soon]}>
    <Txt color={isSoon ? "#8a3f16" : colors.text} maxFontSizeMultiplier={1.2} style={styles.dateDay}>
      {Number(day.slice(8))}
    </Txt>
    <Txt color={isSoon ? "#8a3f16" : colors.text} maxFontSizeMultiplier={1.2} style={styles.dateMonth}>
      {MONTHS[Number(day.slice(5, 7)) - 1]}
    </Txt>
  </View>
);

const LibraryRow = ({ Icon, title, count, onPress }: { Icon: typeof Award; title: string; count: number; onPress: () => void }) => (
  <Press accessibilityLabel={`${title}: ${count}`} onPress={onPress} style={styles.library}>
    <Icon size={20} color={colors.text} />
    <Txt style={styles.grow}>{title}</Txt>
    <Txt variant="secondary" color={colors.secondary}>
      {count}
    </Txt>
    <Go />
  </Press>
);

function Empty() {
  const { openCourse, openBook } = useLearn();
  return (
    <>
      <Card style={styles.empty}>
        <View style={styles.emptyText}>
          <Txt variant="sheetTitle" accessibilityRole="header">
            Czego się teraz uczysz?
          </Txt>
          <Txt color={colors.secondary} style={styles.emptyLead}>
            Dodaj kurs albo książkę. Czas nauki policzymy z lekcji i z nawyku czytania.
          </Txt>
        </View>
        <View style={styles.adds}>
          <AddCourse isFirst onPress={() => openCourse(null)} />
          <View style={styles.line} />
          <AddBook isFirst onPress={() => openBook(null)} />
        </View>
      </Card>
      <SectionHead title="Cel tygodnia" />
      <Card>
        <GoalStepper title="Nauka" />
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  strong: { fontFamily: fonts.semibold },
  carousel: { marginHorizontal: -GUTTER, flexGrow: 0 },
  carouselBody: { paddingHorizontal: GUTTER, paddingVertical: 1, gap: GAP },
  course: { paddingTop: 6, paddingBottom: 16, borderRadius: 28 },
  lesson: { flex: 1, paddingTop: 6, paddingHorizontal: 16 },
  progress: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 14 },
  numbers: { fontFamily: fonts.medium, fontVariant: ["tabular-nums"] },
  done: { paddingHorizontal: 16 },
  row: { flexDirection: "row", alignItems: "center" },
  reading: { minHeight: 60, flexDirection: "row", alignItems: "center", gap: 12, paddingLeft: 16, paddingRight: 8, paddingVertical: 9 },
  bookBar: { marginTop: 7, marginBottom: 6 },
  page: { minHeight: 44, minWidth: 58, borderRadius: 22, marginRight: 12, paddingHorizontal: 12, alignItems: "center", justifyContent: "center", backgroundColor: colors.quiet },
  pageNumber: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 17, fontVariant: ["tabular-nums"] },
  pageOf: { lineHeight: 13 },
  date: { width: 42, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "#f2f2f1" },
  soon: { backgroundColor: "#fbe9df" },
  dateDay: { fontFamily: fonts.bold, fontSize: 17, lineHeight: 19 },
  dateMonth: { fontSize: 12, lineHeight: 14 },
  year: { padding: 16 },
  yearHead: { flexDirection: "row", alignItems: "baseline", gap: 8, marginBottom: 12 },
  count: { fontFamily: fonts.bold, fontSize: 30, lineHeight: 36, letterSpacing: -0.84 },
  pace: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20 },
  library: { minHeight: 54, flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 16 },
  empty: { paddingTop: 22, paddingBottom: 8, borderRadius: 28 },
  emptyText: { paddingHorizontal: 20, paddingBottom: 10 },
  adds: { paddingHorizontal: 4 },
  emptyLead: { paddingTop: 4 },
  line: { height: StyleSheet.hairlineWidth, marginLeft: 66, marginRight: 16, backgroundColor: colors.line },
});
