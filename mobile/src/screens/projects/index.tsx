import ChartGantt from "lucide-react-native/icons/chart-gantt";
import Check from "lucide-react-native/icons/check";
import Flag from "lucide-react-native/icons/flag";
import FolderKanban from "lucide-react-native/icons/folder-kanban";
import Plus from "lucide-react-native/icons/plus";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import { Button } from "~/components/button";
import { Card, CardList, Dot, Row } from "~/components/card";
import { Place } from "~/components/place";
import { Press } from "~/components/press";
import { BackPill, RoundButtons } from "~/components/round-buttons";
import { SectionHead } from "~/components/section-head";
import { Txt } from "~/components/text";
import { Go, LinkRow } from "~/screens/learn/look";
import { blocksText } from "~/screens/today/words";
import { colors, fonts } from "~/theme";

import { Hatch, ProjectRow, TaskRow, Tick, Track } from "./look";
import { colorOf, nearRows, nearText, overview, weekSummary } from "./model";
import { useProjects } from "./provider";

const FIRST_NEAR = 4;

export function ProjectsScreen() {
  const { data, openAdd, openProject } = useProjects();
  const router = useRouter();
  // From another module: a new project
  const { add, link } = useLocalSearchParams<{ add?: string; link?: string }>();
  const opened = useRef<string | null>(null);
  const openLinked = useEffectEvent(() => {
    if (!link || opened.current === link) return;
    opened.current = link;
    if (add) openProject(null);
  });
  useEffect(() => openLinked(), [link]);
  return (
    <Place
      title="Projekty"
      lead={weekSummary(data).lead}
      left={<BackPill label="Moduły" accessibilityLabel="Wróć do modułów" onPress={() => router.dismissTo("/moduly")} />}
      right={<RoundButtons actions={[{ Icon: Plus, label: "Dodaj", onPress: openAdd }]} />}
    >
      {data.projects.length === 0 ? <Empty onAdd={() => openProject(null)} /> : <Portfolio />}
    </Place>
  );
}

function Portfolio() {
  const { data, busy, setFilter } = useProjects();
  const router = useRouter();
  const open = (id: string) => router.push({ pathname: "/moduly/projekty/projekt/[id]", params: { id } });
  const { alarms, others, hasNone } = overview(data, busy);
  return (
    <>
      {alarms.map((alarm) => (
        <Alarm key={alarm.project.id} alarm={alarm} onOpen={() => open(alarm.project.id)} />
      ))}
      {others.length > 0 && (
        <>
          {alarms.length > 0 && <SectionHead title="Pozostałe w toku" />}
          {alarms.length === 0 && <SectionHead title="W toku" />}
          <CardList>
            {others.map((project) => (
              <ProjectRow key={project.id} project={project} today={data.today} onOpen={() => open(project.id)} />
            ))}
          </CardList>
        </>
      )}
      {hasNone && (
        <Card>
          <Row
            title="Nic w toku"
            detail="zacznij planowany albo wznów wstrzymany"
            trailing={<Go />}
            onPress={() => {
              setFilter({ status: data.projects.some(({ status }) => status === "plan") ? "plan" : "hold", areaId: null });
              router.push("/moduly/projekty/wszystkie");
            }}
          />
        </Card>
      )}
      <Near onOpen={open} />
      <Week />
      <View style={styles.links}>
        <CardList inset={48}>
          <PageRow
            Icon={FolderKanban}
            title="Wszystkie projekty"
            value={String(data.projects.length)}
            onPress={() => {
              setFilter({ status: "wip" });
              router.push("/moduly/projekty/wszystkie");
            }}
          />
          <PageRow Icon={ChartGantt} title="Oś czasu" onPress={() => router.push("/moduly/projekty/os")} />
        </CardList>
      </View>
    </>
  );
}

function Alarm({ alarm: { project, state, slots, scale, offer, planned }, onOpen }: { alarm: ReturnType<typeof overview>["alarms"][number]; onOpen: () => void }) {
  const { openRescue } = useProjects();
  return (
    <Card style={styles.alarm}>
      <Press accessibilityLabel={`${project.title}, ${state.label.toLowerCase()}`} onPress={onOpen} style={styles.alarmHead}>
        <View style={styles.grow}>
          <Txt variant="secondary" color={state.color} style={styles.strong}>
            {state.label}
          </Txt>
          <Txt style={styles.alarmName}>{project.title}</Txt>
        </View>
        <Go />
      </Press>
      <View style={styles.alarmBody}>
        <Txt>{state.text}</Txt>
        {scale && (
          <View style={styles.scale}>
            <Track>
              <View style={[styles.untilDue, { width: `${scale.part}%`, backgroundColor: colorOf(project) }]} />
              <Hatch style={[styles.after, { left: `${scale.part}%` }]} />
              <Tick isDue at={scale.part} />
            </Track>
            <View style={styles.scaleText}>
              <Txt style={styles.small} color={colors.secondary}>
                dziś
              </Txt>
              <Txt style={styles.small} color={colors.secondary}>
                {scale.due}
              </Txt>
              <Txt style={[styles.small, styles.strong]} color={colors.now}>
                {scale.end}
              </Txt>
            </View>
          </View>
        )}
        {slots.length > 0 && (
          <>
            <Txt variant="secondary" color={colors.secondary} style={styles.offer}>
              {offer}
            </Txt>
            <Button label={`Zaplanuj ${blocksText(slots.length)}`} accessibilityLabel={`Zaplanuj ${blocksText(slots.length)}: ${project.title}`} onPress={() => openRescue(project)} />
          </>
        )}
        {planned !== "" && (
          <View style={styles.planned}>
            <Check size={18} color={colors.link} strokeWidth={2.5} />
            <Txt color={colors.link} style={[styles.grow, styles.medium]}>
              {planned}
            </Txt>
          </View>
        )}
      </View>
    </Card>
  );
}

function Near({ onOpen }: { onOpen: (id: string) => void }) {
  const { data, actions, openTask } = useProjects();
  const [hasAll, setAll] = useState(false);
  const rows = nearRows(data);
  if (rows.length === 0) return null;
  const isLong = rows.length > FIRST_NEAR && !hasAll;
  return (
    <>
      <SectionHead title="Najbliższe terminy" link="Dodaj" linkLabel="Dodaj zadanie" onLink={() => openTask(null, null)} />
      <CardList inset={58}>
        {(isLong ? rows.slice(0, FIRST_NEAR) : rows).map(({ key, project, task, due, title, detail }) => {
          if (task) return <TaskRow key={key} task={task} project={project} data={data} onCheck={() => void actions.checkTask(task, project, data.today)} onOpen={() => openTask(task, project)} />;
          const { when, isUrgent } = nearText(due, data.today);
          return (
            <Press key={key} accessibilityLabel={`Otwórz projekt: ${project.title}. ${title}, ${detail}, ${when}`} onPress={() => onOpen(project.id)} style={styles.near}>
              <View style={styles.flag}>
                <Flag size={20} color={colors.secondary} />
              </View>
              <View style={styles.grow}>
                <Txt variant="bodyStrong">{title}</Txt>
                <Txt variant="secondary" color={colors.secondary}>
                  {detail}
                </Txt>
              </View>
              <Txt variant="secondary" color={isUrgent ? colors.now : colors.secondary} style={isUrgent && styles.strong}>
                {when}
              </Txt>
            </Press>
          );
        })}
        {isLong && <LinkRow label={`Pokaż wszystkie ${rows.length}`} onPress={() => setAll(true)} />}
      </CardList>
    </>
  );
}

function Week() {
  const { data } = useProjects();
  const { tasks, left, time, plan, rows } = weekSummary(data);
  if (rows.length === 0) return null;
  return (
    <>
      <SectionHead title="Ten tydzień" />
      <Card style={styles.week}>
        <View style={styles.numbers}>
          <Count label="Zadania" value={tasks} detail={left} />
          <Count label="Czas z bloków" value={time} detail={plan} />
        </View>
        <View style={styles.stack}>
          {rows.map(({ project, plan: minutes, part }) => (
            <View key={project.id} style={[styles.share, { flex: minutes, backgroundColor: `${colorOf(project)}2e` }]}>
              <View style={[styles.shareDone, { width: `${part * 100}%`, backgroundColor: colorOf(project) }]} />
            </View>
          ))}
        </View>
        {rows.map(({ project, text }) => (
          <View key={project.id} style={styles.time}>
            <Dot color={colorOf(project)} />
            <Txt style={styles.grow}>{project.title}</Txt>
            <Txt variant="secondary" color={colors.secondary}>
              {text}
            </Txt>
          </View>
        ))}
      </Card>
    </>
  );
}
const Count = ({ label, value, detail }: { label: string; value: string; detail: string }) => (
  <View style={styles.grow}>
    <Txt variant="secondary" color={colors.secondary}>
      {label}
    </Txt>
    <Txt style={styles.count}>{value}</Txt>
    <Txt variant="secondary" color={colors.secondary}>
      {detail}
    </Txt>
  </View>
);

// `value`: undefined for a row that does something by itself
export const PageRow = ({ Icon, title, value = "", isAction, onPress }: { Icon: typeof Flag; title: string; value?: string; isAction?: boolean; onPress: () => void }) => (
  <Press accessibilityLabel={value ? `${title}: ${value}` : title} onPress={onPress} style={styles.page}>
    <Icon size={20} color={colors.text} />
    <Txt style={styles.grow}>{title}</Txt>
    {value !== "" && (
      <Txt variant="secondary" color={colors.secondary}>
        {value}
      </Txt>
    )}
    {!isAction && <Go />}
  </Press>
);

const Empty = ({ onAdd }: { onAdd: () => void }) => (
  <Card style={styles.empty}>
    <Txt variant="sheetTitle" accessibilityRole="header">
      Nad czym pracujesz?
    </Txt>
    <Txt color={colors.secondary} style={styles.emptyText}>
      Podaj termin i zadania. Z tempa pracy policzymy, czy zdążysz, a w Kalendarzu znajdziemy na to godziny.
    </Txt>
    <Button label="Dodaj projekt" onPress={onAdd} />
  </Card>
);

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  medium: { fontFamily: fonts.medium },
  strong: { fontFamily: fonts.semibold },
  small: { fontSize: 13, lineHeight: 18 },
  alarm: { borderRadius: 28, paddingTop: 6, paddingBottom: 16, marginBottom: 12 },
  alarmHead: { minHeight: 60, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 9 },
  alarmName: { fontFamily: fonts.bold, fontSize: 20, lineHeight: 25, letterSpacing: -0.4 },
  alarmBody: { paddingTop: 2, paddingHorizontal: 16 },
  scale: { paddingTop: 16, paddingBottom: 2 },
  untilDue: { position: "absolute", top: 0, bottom: 0, left: 0, borderTopLeftRadius: 6, borderBottomLeftRadius: 6 },
  after: { position: "absolute", top: 0, bottom: 0, right: 0, borderTopRightRadius: 6, borderBottomRightRadius: 6 },
  scaleText: { flexDirection: "row", justifyContent: "space-between", paddingTop: 9 },
  offer: { fontSize: 15, lineHeight: 20, paddingTop: 8, paddingBottom: 14 },
  planned: { flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 10 },
  near: { minHeight: 54, flexDirection: "row", alignItems: "center", paddingVertical: 8, paddingRight: 16, gap: 10 },
  flag: { width: 58, marginRight: -10, alignItems: "center" },
  week: { borderRadius: 28, padding: 16 },
  numbers: { flexDirection: "row", gap: 12 },
  count: { fontFamily: fonts.bold, fontSize: 26, lineHeight: 32, letterSpacing: -0.68, fontVariant: ["tabular-nums"] },
  stack: { flexDirection: "row", gap: 2, height: 12, borderRadius: 6, overflow: "hidden", marginTop: 16, marginBottom: 8 },
  share: { minWidth: 3 },
  shareDone: { height: "100%" },
  time: { minHeight: 34, flexDirection: "row", alignItems: "center", gap: 10 },
  links: { paddingTop: 24 },
  page: { minHeight: 54, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16 },
  empty: { borderRadius: 28, paddingTop: 22, paddingHorizontal: 16, paddingBottom: 16 },
  emptyText: { paddingTop: 4, paddingBottom: 18 },
});
