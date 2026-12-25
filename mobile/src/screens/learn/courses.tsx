import Award from "lucide-react-native/icons/award";
import Plus from "lucide-react-native/icons/plus";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import type { Course } from "@/features/learn/model";
import { plPlural } from "@/features/sport/model";

import { CardList } from "~/components/card";
import { Chip, Chips } from "~/components/choices";
import { Press } from "~/components/press";
import { SearchField } from "~/components/search-field";
import { Txt } from "~/components/text";
import { colors, fonts } from "~/theme";

import { Bar, CourseTile, Empty } from "./look";
import { COURSE_FILTERS, coursesOf, courseText, noCoursesText } from "./model";
import { LearnPage } from "./page";
import { useLearn } from "./provider";

export function CoursesScreen() {
  const { data, openCourse } = useLearn();
  const router = useRouter();
  const { status: asked } = useLocalSearchParams<{ status?: string }>();
  const [status, setStatus] = useState<Course["status"]>(asked === "plan" ? "plan" : "active");
  const [text, setText] = useState("");
  const isSearching = text.trim() !== "";
  const courses = coursesOf(data, status, text);
  return (
    <LearnPage title="Kursy" lead={`${plPlural(data.courses.length, "kurs", "kursy", "kursów")}${isSearching ? ", szukasz we wszystkich" : ""}`} add={{ Icon: Plus, label: "Dodaj kurs", onPress: () => openCourse(null) }}>
      <SearchField label="Szukaj kursu" placeholder="Nazwa albo platforma" value={text} onChange={setText} />
      <View style={styles.filters}>
        <Chips isTight label="Status">
          {COURSE_FILTERS.map(([value, label]) => (
            <Chip
              key={value}
              role="radio"
              isWhite
              isTight
              label={`${label} ${data.courses.filter((course) => course.status === value).length}`}
              isOn={!isSearching && value === status}
              onPress={() => {
                setStatus(value);
                setText("");
              }}
            />
          ))}
        </Chips>
      </View>
      {courses.length > 0 ? (
        <CardList inset={72}>
          {courses.map((course) => (
            <CourseRow key={course.id} course={course} onOpen={() => router.push({ pathname: "/moduly/nauka/kurs/[id]", params: { id: course.id, from: "courses" } })} />
          ))}
        </CardList>
      ) : (
        <Empty>{noCoursesText(status, text)}</Empty>
      )}
    </LearnPage>
  );
}

function CourseRow({ course, onOpen }: { course: Course; onOpen: () => void }) {
  const { data, actions } = useLearn();
  const { row, part, progress } = courseText(course, data);
  const isActive = course.status === "active";
  return (
    <View style={styles.row}>
      <Press accessibilityLabel={`Otwórz kurs: ${course.title}`} onPress={onOpen} containerStyle={styles.grow} style={styles.course}>
        <CourseTile course={course} />
        <View style={styles.grow}>
          <Txt variant="bodyStrong">{course.title}</Txt>
          <Txt variant="secondary" color={colors.secondary} numberOfLines={1}>
            {row}
          </Txt>
          {isActive && <Bar part={part} color="#7b93d6" style={styles.bar} />}
        </View>
        {isActive && (
          <Txt variant="secondary" color={colors.secondary} style={styles.progress}>
            {progress}
          </Txt>
        )}
        {course.status === "fin" && <Award size={22} color={colors.green} />}
      </Press>
      {course.status === "plan" && (
        <View style={styles.start}>
          <Chip label="Zacznij" accessibilityLabel={`Zacznij kurs: ${course.title}`} onPress={() => void actions.startCourse(course)} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  filters: { paddingTop: 10, paddingBottom: 12 },
  row: { flexDirection: "row", alignItems: "center" },
  course: { minHeight: 60, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 9 },
  bar: { marginTop: 7, marginBottom: 3 },
  progress: { fontFamily: fonts.medium, fontVariant: ["tabular-nums"] },
  start: { marginRight: 14 },
});
