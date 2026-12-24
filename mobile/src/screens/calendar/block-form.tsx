import Plus from "lucide-react-native/icons/plus";
import { type ReactNode, useEffect, useState } from "react";
import { ScrollView, StyleSheet, TextInput, View } from "react-native";

import { CATEGORY_COLORS } from "@/features/categories/colors";
import type { BlockTaskOption } from "@/features/projects/block-tasks";
import type { StartInsight } from "@/features/today/insight-model";
import { WEEKDAYS, WEEKDAYS_SHORT } from "@/features/calendar/pl";
import { dm, hoursText } from "@/features/travel/model";
import { PASTEL } from "@/features/today/today-stats";

import { run } from "~/auth/session";
import { Button } from "~/components/button";
import { Card, CardList, Dot } from "~/components/card";
import { CheckMark, RadioMark, TimeWheel } from "~/components/choices";
import { Press } from "~/components/press";
import type { SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { Toggle } from "~/components/toggle";
import { colorOf } from "~/screens/today/day";
import { capital, clockText, dayText, weekdayShort } from "~/screens/today/words";
import { bottomEdge, colors, fonts, GUTTER, shadow } from "~/theme";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Footnote, projectColor } from "./block-sheet";
import { canSave, type Draft, endText, errorOf, hasEarlyEnd, hasProjectField, hintOf, needsTasks, type Original, patchOf, type Project, projectChoices, REPEATS, repeatText, type TaskList, withRepeat, withStart } from "./form-model";
import type { LoadedCalendar } from "./model";
import { MonthPicker } from "./month-picker";

export type Form = { original: Original | null; draft: Draft };
export type OnSave = (draft: Draft, project: Project | null, list: TaskList | null) => void;
type Props = {
  form: Form;
  data: LoadedCalendar;
  today: string;
  insight: StartInsight | null;
  onCategory: (name: string, color: string, onSaved: (id: string) => void) => void;
  onSave: OnSave;
};

export const formParts = (id: number, props: Props): SheetParts => ({ title: props.form.original ? "Edytuj blok" : "Nowy blok", isTall: true, body: <FormBody {...props} key={id} /> });

type Field = "category" | "day" | "from" | "to" | "repeat" | "until" | "project" | "tasks" | null;
type Options = { projectId: string; options: BlockTaskOption[]; list: TaskList } | { projectId: string; options: null };

function FormBody({ form: { original, draft: first }, data, today, insight, onCategory, onSave }: Props) {
  const insets = useSafeAreaInsets();
  const { clock, weekStart } = data.profile;
  const [draft, setDraft] = useState(first);
  const [open, setOpen] = useState<Field>(null);
  const [added, setAdded] = useState<{ id: string; name: string; color: string }[]>([]);
  const change = (next: Partial<Draft>) => setDraft((now) => ({ ...now, ...next }));
  const [lengthMin, setLength] = useState(first.endMin - first.startMin);
  const toggle = (field: Field) => {
    if (field === "from") setLength(draft.endMin - draft.startMin);
    setOpen(open === field ? (field === "until" ? "repeat" : null) : field);
  };

  const categories = [...data.categories.filter((category) => !category.is_system), ...added.filter(({ id }) => !data.categories.some((category) => category.id === id))];
  const hasProject = hasProjectField(data, original, draft.categoryId);
  const project = hasProject ? draft.project : null;
  const [tasks, reload] = useTaskOptions(project?.id ?? null, original);
  const loaded = tasks?.options ? tasks : null;
  const hasFailed = tasks?.options === null;
  const chosen = draft.tasks ?? loaded?.list.pinned ?? [];
  const names = loaded?.options.filter(({ id }) => chosen.includes(id)).map(({ title }) => title) ?? [];

  const { startMin, endMin } = draft;
  const error = errorOf(draft);
  const isEndEarly = hasEarlyEnd(draft, original);
  const isMissingTasks = !loaded && original !== null && needsTasks(original, patchOf(original, draft, project), project);
  const hint = hintOf(insight, draft);
  const day = dayText(draft.date, today);
  return (
    <>
      <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
        <Card style={styles.field}>
          <TextInput value={draft.title} onChangeText={(title) => change({ title })} accessibilityLabel="Tytuł" placeholder="Tytuł, np. Nauka C#" placeholderTextColor="#75757c" maxLength={120} autoComplete="off" returnKeyType="done" style={styles.title} />
        </Card>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={styles.categories} contentContainerStyle={styles.categoriesBody} accessibilityLabel="Kategoria">
          {categories.map(({ id, name, color }) => {
            const isOn = draft.categoryId === id;
            return (
              <Press key={id} accessibilityState={{ selected: isOn }} onPress={() => { change({ categoryId: isOn ? null : id }); if (open === "category" || open === "project" || open === "tasks") setOpen(null); }} style={[styles.chip, isOn && styles.chipOn]}>
                <Dot color={data.categories.some((category) => category.id === id) ? colorOf(data, id) : swatch(color)} />
                <Txt color={isOn ? "#ffffff" : colors.text} style={styles.chipText}>
                  {name}
                </Txt>
              </Press>
            );
          })}
          <Press accessibilityLabel="Nowa kategoria" accessibilityState={{ expanded: open === "category" }} onPress={() => toggle("category")} style={styles.chip}>
            <Plus size={16} color={colors.text} strokeWidth={2.25} />
            <Txt style={styles.chipText}>Nowa</Txt>
          </Press>
        </ScrollView>
        {open === "category" && (
          <NewCategory
            taken={categories}
            onAdd={(name, color) =>
              onCategory(name, color, (id) => {
                setAdded((list) => [...list, { id, name, color }]);
                change({ categoryId: id });
                setOpen(null);
              })
            }
          />
        )}
        <CardList>
          <Expandable key="day" label="Dzień" value={capital(day.includes(" ") ? day : `${day}, ${weekdayShort(draft.date)} ${dm(draft.date)}`)} isOpen={open === "day"} onToggle={() => toggle("day")}>
            <MonthPicker value={draft.date} today={today} weekStart={weekStart} onChange={(date) => { change({ date }); setOpen(null); }} />
          </Expandable>
          <Expandable key="from" label="Od" value={clockText(startMin, clock)} isOpen={open === "from"} onToggle={() => toggle("from")}>
            <TimeWheel inQuarters value={startMin} onChange={(min) => setDraft((now) => withStart(now, min, lengthMin))} />
          </Expandable>
          <Expandable key="to" label="Do" value={error ? endText(endMin, clock) : `${endText(endMin, clock)}, ${hoursText(endMin - startMin)}`} isOpen={open === "to"} onToggle={() => toggle("to")}>
            <TimeWheel inQuarters hasEnd value={endMin} onChange={(min) => change({ endMin: min })} />
          </Expandable>
        </CardList>
        {error && (
          <Txt accessibilityRole="alert" variant="secondary" color={colors.danger} style={styles.error}>
            {error}
          </Txt>
        )}
        {hint && (
          <View style={[styles.hint, hint.fix ? styles.late : styles.good]}>
            <Txt style={styles.hintText}>{hint.text}</Txt>
            {hint.fix && (
              <Press onPress={() => { change(hint.fix!); setOpen(null); }} style={styles.fix}>
                <Txt color={colors.orangeText} style={styles.fixText}>{`Ustaw ${clockText(hint.fix.startMin, clock)}–${endText(hint.fix.endMin, clock)}`}</Txt>
              </Press>
            )}
          </View>
        )}
        <CardList>
          <Expandable key="repeat" label="Powtarzanie" value={repeatText(draft)} isOpen={open === "repeat" || open === "until"} onToggle={() => setOpen(open === "repeat" || open === "until" ? null : "repeat")}>
            <View style={styles.repeat}>
              <View accessibilityRole="radiogroup" accessibilityLabel="Powtarzanie">
                {REPEATS.map(({ value, label }, i) => (
                  <Option key={value} label={label} isOn={draft.repeat === value} isFirst={i === 0} onPress={() => setDraft(withRepeat(draft, value))} />
                ))}
              </View>
              {draft.repeat === "custom" && (
                <View style={styles.weekdays} accessibilityLabel="Dni tygodnia">
                  {[1, 2, 3, 4, 5, 6, 7].map((weekday) => {
                    const isOn = draft.weekdays.includes(weekday);
                    return (
                      <Press key={weekday} accessibilityLabel={WEEKDAYS[weekday]} accessibilityState={{ selected: isOn }} onPress={() => change({ weekdays: isOn ? draft.weekdays.filter((other) => other !== weekday) : [...draft.weekdays, weekday] })} containerStyle={styles.grow} style={[styles.weekday, isOn && styles.chipOn]}>
                        <Txt color={isOn ? "#ffffff" : colors.text} style={styles.chipText}>
                          {WEEKDAYS_SHORT[weekday]}
                        </Txt>
                      </Press>
                    );
                  })}
                </View>
              )}
              {draft.repeat !== "none" && (
                <>
                  <ValueRow label="Do kiedy" value={draft.until ? `${dm(draft.until)}.${draft.until.slice(0, 4)}` : "bez końca"} isOpen={open === "until"} isInner onPress={() => toggle("until")} />
                  {open === "until" && <MonthPicker value={draft.until ?? draft.date} today={today} weekStart={weekStart} from={draft.date} onChange={(until) => { change({ until }); setOpen("repeat"); }} />}
                  {draft.until && (
                    <Press onPress={() => { change({ until: null }); setOpen("repeat"); }} style={styles.endless}>
                      <Txt variant="bodyStrong" color={colors.link}>
                        Bez końca
                      </Txt>
                    </Press>
                  )}
                  <Txt variant="secondary" color={colors.secondary} style={styles.repeatNote}>
                    Każde powtórzenie ma własną, pustą listę zadań.
                  </Txt>
                </>
              )}
            </View>
          </Expandable>
          {hasProject && (
            <Expandable key="project" label="Projekt" value={project?.title ?? "Bez projektu"} isOpen={open === "project"} onToggle={() => toggle("project")}>
              <View style={styles.options} accessibilityRole="radiogroup" accessibilityLabel="Projekt">
                {[null, ...projectChoices(data, original)].map((choice, i) => (
                  <Option key={choice?.id ?? "none"} label={choice?.title ?? "Bez projektu"} dot={choice ? projectColor(choice) : "#d4d4d8"} isOn={project?.id === choice?.id} isFirst={i === 0} onPress={() => { change({ project: choice, tasks: null }); setOpen(null); }} />
                ))}
              </View>
            </Expandable>
          )}
          {project && hasFailed && <ValueRow key="failed" label="Zadania z projektu" value="Wczytaj ponownie" isOpen={false} onPress={reload} />}
          {loaded && loaded.options.length > 0 && (
            <Expandable key="tasks" label="Zadania z projektu" value={names.join(", ") || "Bez zadań"} isOpen={open === "tasks"} onToggle={() => toggle("tasks")}>
              <View style={styles.options}>
                {loaded.options.map(({ id, title, sub }, i) => {
                  const isOn = chosen.includes(id);
                  return (
                    <View key={id}>
                      {i > 0 && <View style={styles.line} />}
                      <Press accessibilityRole="checkbox" accessibilityState={{ checked: isOn }} onPress={() => change({ tasks: isOn ? chosen.filter((other) => other !== id) : [...chosen, id] })} style={styles.task}>
                        <CheckMark isOn={isOn} />
                        <Txt style={styles.grow}>{title}</Txt>
                        {sub !== "" && (
                          <Txt variant="secondary" color={colors.secondary} style={styles.sub}>
                            {sub.replaceAll(" · ", ", ")}
                          </Txt>
                        )}
                      </Press>
                    </View>
                  );
                })}
              </View>
            </Expandable>
          )}
          <View key="remind" style={styles.remind}>
            <Toggle label="Przypomnij 5 min wcześniej" isOn={draft.remind} onChange={(remind) => change({ remind })} />
          </View>
        </CardList>
        {isEndEarly && (
          <Txt accessibilityRole="alert" variant="secondary" color={colors.danger} style={styles.error}>
            Koniec powtarzania nie może być przed początkiem.
          </Txt>
        )}
        {project && names.length > 0 && draft.repeat !== "none" && <Footnote>Zadania trafią do pierwszego terminu, nie do każdego powtórzenia.</Footnote>}
        {project && <Footnote>Po oznaczeniu „Zrobione” czas bloku doliczy się do projektu.</Footnote>}
        <Card style={styles.noteCard}>
          <TextInput value={draft.note} onChangeText={(note) => change({ note })} accessibilityLabel="Notatka" placeholder="Notatka" placeholderTextColor="#75757c" multiline maxLength={2000} style={styles.note} />
        </Card>
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: bottomEdge(insets.bottom, 30) }]}>
        <Button isLarge label={original ? "Zapisz" : "Dodaj blok"} disabled={!canSave(draft, original) || isMissingTasks} onPress={() => onSave(draft, project, loaded?.list ?? null)} />
      </View>
    </>
  );
}

// null while they load; `options: null` when they could not be read
function useTaskOptions(projectId: string | null, original: Original | null): [Options | null, () => void] {
  const [answer, setAnswer] = useState<Options | null>(null);
  const [attempt, setAttempt] = useState(0);
  const blockId = original?.occurrence.blockId;
  const date = original?.date;
  useEffect(() => {
    if (!projectId) return;
    let isCurrent = true;
    void run("loadBlockTaskOptions", projectId, blockId && date ? { blockId, date } : null).then((reply) => {
      if (!isCurrent) return;
      const result = reply.ok && "result" in reply && reply.result.ok ? reply.result : null;
      setAnswer(result ? { projectId, options: result.options, list: { ids: result.options.map(({ id }) => id), pinned: result.pinned, today: result.today, nowMin: result.nowMin } } : { projectId, options: null });
    });
    return () => {
      isCurrent = false;
    };
  }, [projectId, blockId, date, attempt]);
  const reload = () => {
    setAnswer(null);
    setAttempt(attempt + 1);
  };
  return [answer?.projectId === projectId ? answer : null, reload];
}

const swatch = (color: string) => PASTEL[color] ?? "#c4c4cc";

function NewCategory({ taken, onAdd }: { taken: { name: string; color: string }[]; onAdd: (name: string, color: string) => void }) {
  const [name, setName] = useState("");
  const [color, setColor] = useState<string>((CATEGORY_COLORS.find(({ hex }) => !taken.some((category) => category.color === hex)) ?? CATEGORY_COLORS[0]).hex);
  const wanted = name.trim();
  const isTaken = taken.some((category) => category.name.toLowerCase() === wanted.toLowerCase());
  return (
    <Card style={styles.newCategory}>
      <TextInput autoFocus value={name} onChangeText={setName} accessibilityLabel="Nazwa kategorii" placeholder="Nazwa kategorii" placeholderTextColor="#75757c" maxLength={30} autoComplete="off" returnKeyType="done" style={styles.input} />
      {isTaken && (
        <Txt accessibilityRole="alert" variant="secondary" color={colors.danger} style={styles.taken}>
          Taka kategoria już jest.
        </Txt>
      )}
      <View style={styles.swatches} accessibilityRole="radiogroup" accessibilityLabel="Kolor">
        {CATEGORY_COLORS.map(({ name: label, hex }) => (
          <Press key={hex} accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked: color === hex }} onPress={() => setColor(hex)} containerStyle={styles.grow} style={styles.swatchPlace}>
            <View style={[styles.swatch, { backgroundColor: swatch(hex) }, color === hex && styles.swatchOn]} />
          </Press>
        ))}
      </View>
      <Button kind="quiet" label="Dodaj kategorię" disabled={!wanted || isTaken} onPress={() => onAdd(wanted, color)} />
    </Card>
  );
}

function ValueRow({ label, value, isOpen, isInner, onPress }: { label: string; value: string; isOpen: boolean; isInner?: boolean; onPress: () => void }) {
  return (
    <Press accessibilityLabel={`${label}: ${value}`} accessibilityState={{ expanded: isOpen }} onPress={onPress} style={[styles.row, isInner && styles.inner]}>
      <Txt>{label}</Txt>
      <View style={[styles.value, isOpen && styles.chipOn]}>
        <Txt color={isOpen ? "#ffffff" : colors.text} numberOfLines={1} style={styles.valueText}>
          {value}
        </Txt>
      </View>
    </Press>
  );
}

function Expandable({ children, onToggle, ...row }: { label: string; value: string; isOpen: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <>
      <ValueRow {...row} onPress={onToggle} />
      {row.isOpen && children}
    </>
  );
}

function Option({ label, dot, isOn, isFirst, onPress }: { label: string; dot?: string; isOn: boolean; isFirst: boolean; onPress: () => void }) {
  return (
    <View>
      {!isFirst && <View style={styles.line} />}
      <Press accessibilityRole="radio" accessibilityState={{ checked: isOn }} onPress={onPress} style={styles.option}>
        {dot && <Dot color={dot} />}
        <Txt style={styles.grow}>{label}</Txt>
        <RadioMark isOn={isOn} />
      </Press>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  body: { paddingHorizontal: GUTTER, paddingBottom: 24, gap: 16 },
  field: { paddingHorizontal: 18 },
  title: { minHeight: 56, padding: 0, fontFamily: fonts.semibold, fontSize: 18, letterSpacing: -0.2, color: colors.text, outlineWidth: 0 },
  input: { minHeight: 56, padding: 0, fontFamily: fonts.regular, fontSize: 17, color: colors.text, outlineWidth: 0 },
  categories: { marginHorizontal: -GUTTER, flexGrow: 0 },
  categoriesBody: { gap: 8, paddingHorizontal: GUTTER },
  chip: { minHeight: 44, borderRadius: 22, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: colors.card, boxShadow: shadow.card },
  chipOn: { backgroundColor: colors.text },
  chipText: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 20 },
  newCategory: { paddingHorizontal: 18, paddingBottom: 14 },
  taken: { paddingBottom: 8 },
  swatches: { flexDirection: "row", marginHorizontal: -6, marginBottom: 12 },
  swatchPlace: { height: 44, alignItems: "center", justifyContent: "center" },
  swatch: { width: 32, height: 32, borderRadius: 16 },
  swatchOn: { boxShadow: "0 0 0 2.5px #fafaf9, 0 0 0 5px #18181b" },
  row: { minHeight: 54, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, paddingHorizontal: 16, paddingVertical: 9 },
  inner: { minHeight: 48, paddingLeft: 28, paddingVertical: 6, marginTop: 6 },
  value: { minHeight: 36, borderRadius: 12, paddingHorizontal: 12, justifyContent: "center", backgroundColor: colors.quiet, flexShrink: 1 },
  valueText: { fontSize: 16, lineHeight: 22, fontVariant: ["tabular-nums"] },
  error: { paddingHorizontal: 4 },
  hint: { borderRadius: 20, paddingVertical: 14, paddingHorizontal: 16 },
  late: { backgroundColor: colors.warning, paddingBottom: 4 },
  good: { backgroundColor: "#e6efe8" },
  hintText: { fontSize: 15, lineHeight: 21 },
  fix: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  fixText: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20 },
  repeat: { paddingBottom: 10 },
  options: { paddingBottom: 8 },
  option: { minHeight: 46, flexDirection: "row", alignItems: "center", gap: 12, paddingLeft: 28, paddingRight: 16 },
  line: { position: "absolute", top: 0, left: 16, right: 16, height: StyleSheet.hairlineWidth, backgroundColor: colors.line },
  weekdays: { flexDirection: "row", gap: 4, paddingHorizontal: 10, paddingTop: 8 },
  weekday: { height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.quiet },
  endless: { minHeight: 44, justifyContent: "center", paddingHorizontal: 28, alignSelf: "flex-start" },
  repeatNote: { paddingTop: 10, paddingHorizontal: 16 },
  task: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 12, paddingLeft: 24, paddingRight: 16, paddingVertical: 6 },
  sub: { maxWidth: "45%", textAlign: "right" },
  remind: { minHeight: 54, justifyContent: "center", marginHorizontal: -2 },
  noteCard: { paddingHorizontal: 18, paddingVertical: 6 },
  note: { minHeight: 64, padding: 0, paddingVertical: 8, textAlignVertical: "top", fontFamily: fonts.regular, fontSize: 17, lineHeight: 24, color: colors.text, outlineWidth: 0 },
  footer: { paddingTop: 10, paddingHorizontal: GUTTER, backgroundColor: colors.background },
});
