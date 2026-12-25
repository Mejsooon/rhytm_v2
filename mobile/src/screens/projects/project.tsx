import CalendarIcon from "lucide-react-native/icons/calendar";
import Clock from "lucide-react-native/icons/clock";
import Flag from "lucide-react-native/icons/flag";
import MessageCircle from "lucide-react-native/icons/message-circle";
import Pause from "lucide-react-native/icons/pause";
import History from "lucide-react-native/icons/history";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { refOf } from "@/features/assistant/ref";
import type { Project } from "@/features/projects/model";
import { hoursText } from "@/features/travel/model";

import { Button } from "~/components/button";
import { Card, CardList, Row } from "~/components/card";
import { Chip, ChipLine } from "~/components/choices";
import { SectionHead } from "~/components/section-head";
import { Txt } from "~/components/text";
import { useScreen } from "~/data/screens";
import { DateTile, Empty, LinkRow } from "~/screens/learn/look";
import { blocksText, joined } from "~/screens/today/words";
import { colors, fonts } from "~/theme";
import { useAskAssistant } from "~/screens/assistant/places";

import { Burndown } from "./burndown";
import { PageRow } from "./index";
import { Diamond, Segment, TaskRow, Tick, Track } from "./look";
import { blockText, blockTitle, colorOf, doneMinutes, keyOf, listedBlocks, needsHelp, projectBar, type ProjectState, seriesLine, slotsOf, stateOf, statsOf, taskGroups } from "./model";
import { ProjectsPage } from "./page";
import { useProjects } from "./provider";

export function ProjectScreen() {
  const { data, openProject } = useProjects();
  const { id } = useLocalSearchParams<{ id: string }>();
  const project = data.projects.find((one) => one.id === id);
  if (!project)
    return (
      <ProjectsPage title="Projekt">
        <Empty>Tego projektu już nie ma.</Empty>
      </ProjectsPage>
    );
  const state = stateOf(project, data.today);
  const isActive = project.status === "wip";
  return (
    <ProjectsPage title={project.title} lead={joined(data.areas.find((area) => area.id === project.areaId)?.name, project.repo)} onEdit={() => openProject(project)}>
      <State project={project} state={state} />
      {project.description !== "" && (
        <Txt color={colors.secondary} style={styles.description}>
          {project.description}
        </Txt>
      )}
      {isActive && <Stats project={project} state={state} />}
      <Burndown project={project} state={state} today={data.today} />
      <Tasks key={project.id} project={project} />
      {(isActive || project.future.length > 0) && <Blocks project={project} />}
      <Actions project={project} />
    </ProjectsPage>
  );
}

const START = { plan: { label: "Zacznij teraz", text: "Zaczynasz" }, hold: { label: "Wznów projekt", text: "Wznowiony" }, done: { label: "Przywróć do pracy", text: "Wznowiony" } };
function State({ project, state }: { project: Project; state: ProjectState }) {
  const { data, busy, actions, openRescue, leave } = useProjects();
  const bar = projectBar(project, state, data);
  const color = colorOf(project);
  const slots = needsHelp(state) ? slotsOf(project, busy, data.today).length : 0;
  const start = project.status === "wip" ? null : START[project.status];
  return (
    <Card style={styles.state}>
      <Txt color={state.color} style={styles.stateName}>
        {state.label}
      </Txt>
      <Txt style={styles.stateText}>{state.text}</Txt>
      {bar && (
        <View style={styles.bar}>
          <Track>
            {bar.segments.map((segment, i) => (
              <Segment key={i} {...segment} color={color} tint="2e" style={styles.segment} />
            ))}
            {bar.now !== null && <Tick at={bar.now} />}
            {bar.due !== null && <Tick isDue at={bar.due} />}
            {bar.forecast && <Diamond at={bar.forecast.left} color={bar.forecast.color} />}
          </Track>
          <View style={styles.dates}>
            <Txt style={styles.small} color={colors.secondary}>
              {bar.startText}
            </Txt>
            <Txt numberOfLines={1} style={[styles.small, styles.due, bar.dueAt === null ? styles.dueLeft : { right: `${bar.dueAt}%` }]} color={colors.secondary}>
              {bar.dueText}
            </Txt>
          </View>
          {bar.now !== null && (
            <View style={styles.legend}>
              <View style={styles.mark}>
                <View style={styles.now} />
                <Txt style={styles.tiny} color={colors.secondary}>
                  dziś
                </Txt>
              </View>
              {bar.forecast && (
                <View style={styles.mark}>
                  <View style={[styles.diamond, { backgroundColor: bar.forecast.color }]} />
                  <Txt style={styles.tiny} color={colors.secondary}>
                    prognoza końca
                  </Txt>
                </View>
              )}
            </View>
          )}
        </View>
      )}
      {(slots > 0 || state.key === "ready" || start) && (
        <View style={styles.action}>
          {slots > 0 && <Button label={`Zaplanuj ${blocksText(slots)}`} onPress={() => openRescue(project)} />}
          {state.key === "ready" && <Button label="Zakończ projekt" onPress={() => leave(project, "done")} />}
          {start && <Button label={start.label} onPress={() => void actions.changeProject(project, { kind: "status", to: "wip" }, `${start.text}: ${project.title}`)} />}
        </View>
      )}
    </Card>
  );
}

const Stats = ({ project, state }: { project: Project; state: ProjectState }) => {
  const { data } = useProjects();
  return (
    <Card style={styles.stats}>
      {statsOf(project, state, data).map(({ label, value, detail }, i) => (
        <View key={label} style={[styles.stat, i % 2 === 0 && styles.left, i < 2 && styles.top]}>
          <Txt variant="secondary" color={colors.secondary}>
            {label}
          </Txt>
          <Txt numberOfLines={1} adjustsFontSizeToFit style={styles.value}>
            {value}
          </Txt>
          <Txt variant="secondary" color={colors.secondary} numberOfLines={2}>
            {detail}
          </Txt>
        </View>
      ))}
    </Card>
  );
};

function Tasks({ project }: { project: Project }) {
  const { data, actions, openTask } = useProjects();
  const [picked, setPicked] = useState("all");
  const [hasDone, setDone] = useState(false);
  const { milestones, tasks, status } = project;
  const milestoneId = milestones.some(({ id }) => id === picked) ? picked : "all";
  const { groups, done } = taskGroups(project, milestoneId, data.today);
  const row = (task: Project["tasks"][number]) => <TaskRow key={task.id} isOwn task={task} project={project} data={data} onCheck={() => void actions.checkTask(task, project, data.today)} onOpen={() => openTask(task, project)} />;
  const openCount = (id: string) => tasks.filter((task) => task.status !== "done" && (id === "all" || task.milestoneId === id)).length;
  return (
    <>
      <SectionHead title="Zadania" link="Dodaj" linkLabel="Dodaj zadanie" onLink={() => openTask(null, project, milestoneId === "all" ? undefined : milestoneId)} />
      {milestones.length > 1 && status !== "done" && (
        <View style={styles.chips}>
          <ChipLine label="Kamień" first={milestones.findIndex(({ id }) => id === milestoneId) + 1}>
            {[{ id: "all", name: "Wszystkie" }, ...milestones].map(({ id, name }) => (
              <Chip key={id} role="radio" isWhite label={`${name} ${openCount(id)}`} isOn={id === milestoneId} onPress={() => setPicked(id)} />
            ))}
          </ChipLine>
        </View>
      )}
      {tasks.length === 0 && (
        <Txt color={colors.secondary} style={styles.hint}>
          Podziel projekt na małe zadania. Z tempa policzymy, kiedy skończysz.
        </Txt>
      )}
      {tasks.length > 0 && groups.length === 0 && (
        <Txt color={colors.secondary} style={[styles.hint, styles.above]}>
          {milestoneId === "all" ? "Wszystkie zadania są zrobione." : "Wszystko w tym kamieniu jest zrobione."}
        </Txt>
      )}
      {groups.map(({ id, name, count, isLate, tasks: open }) => (
        <View key={id} style={styles.group}>
          {name !== "" && (
            <View style={styles.groupHead}>
              <Txt style={[styles.grow, styles.groupName]}>{name}</Txt>
              <Txt variant="secondary" color={isLate ? colors.danger : colors.secondary}>
                {count}
              </Txt>
            </View>
          )}
          <CardList inset={58}>{open.map(row)}</CardList>
        </View>
      ))}
      {done.length > 0 && (
        <CardList inset={58}>
          {[<LinkRow key="toggle" label={`${hasDone ? "Ukryj" : "Pokaż"} zrobione ${done.length}`} onPress={() => setDone(!hasDone)} />, ...(hasDone ? done.map(row) : [])]}
        </CardList>
      )}
    </>
  );
}

function Blocks({ project }: { project: Project }) {
  const { data, openBlock } = useProjects();
  const { series, status } = project;
  const blocks = listedBlocks(project);
  const hasSeries = status === "wip" && series !== null && !series.ended;
  return (
    <>
      <SectionHead title="Bloki w Kalendarzu" {...(status === "wip" && { link: "Dodaj", linkLabel: "Dodaj blok", onLink: () => openBlock(null, project) })} />
      {hasSeries && <Txt style={styles.series}>{`Co tydzień: ${seriesLine(series, data.clock)}`}</Txt>}
      {!hasSeries && blocks.length === 0 && (
        <Txt color={colors.secondary} style={styles.hint}>
          Zaplanuj godziny na ten projekt. Zrobione bloki policzą się do czasu.
        </Txt>
      )}
      {blocks.length > 0 && (
        <CardList inset={70}>
          {blocks.map((block) => (
            <Row
              key={keyOf(block)}
              accessibilityLabel={`${blockTitle(block, project)}, ${blockText(block, data)}. Zmień blok`}
              title={blockTitle(block, project)}
              detail={blockText(block, data)}
              leading={<DateTile day={block.date} />}
              trailing={
                <Txt variant="secondary" color={colors.secondary}>
                  {hoursText(block.endMin - block.startMin)}
                </Txt>
              }
              onPress={() => openBlock(block, project)}
            />
          ))}
        </CardList>
      )}
    </>
  );
}

function Actions({ project }: { project: Project }) {
  const { openTime, openLog, leave } = useProjects();
  const ask = useAskAssistant();
  const { status } = project;
  const { data: history } = useScreen("projectHistory", project.id);
  const isActive = status === "wip";
  return (
    <View style={styles.actions}>
      <CardList inset={48}>
        <PageRow key="time" Icon={Clock} title="Czas" value={hoursText(doneMinutes(project))} onPress={() => openTime(project)} />
        <PageRow key="log" Icon={History} title="Dziennik" value={history?.logCount ? String(history.logCount) : ""} onPress={() => openLog(project)} />
        <PageRow key="ask" isAction Icon={MessageCircle} title="Zapytaj o ten projekt" onPress={() => ask({ kind: "project", module: "projects", label: project.title, ref: refOf(project.id) })} />
        {isActive && <PageRow key="hold" isAction Icon={Pause} title="Wstrzymaj" onPress={() => leave(project, "hold")} />}
        {(isActive || status === "hold") && <PageRow key="plan" isAction Icon={CalendarIcon} title="Przenieś do planowanych" onPress={() => leave(project, "plan")} />}
        {status !== "done" && <PageRow key="done" isAction Icon={Flag} title="Zakończ projekt" onPress={() => leave(project, "done")} />}
      </CardList>
    </View>
  );
}

const LINE = { borderColor: colors.line };
const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  small: { fontSize: 13, lineHeight: 18, fontVariant: ["tabular-nums"] },
  tiny: { fontSize: 12, lineHeight: 16 },
  state: { borderRadius: 28, paddingTop: 18, paddingHorizontal: 16, paddingBottom: 16 },
  stateName: { fontFamily: fonts.bold, fontSize: 30, lineHeight: 36, letterSpacing: -0.84 },
  stateText: { paddingTop: 2 },
  bar: { paddingTop: 20 },
  segment: { borderWidth: 0, borderLeftWidth: 1, borderRightWidth: 1, borderColor: colors.card },
  dates: { minHeight: 27, paddingTop: 9 },
  due: { position: "absolute", bottom: 0 },
  dueLeft: { left: 0 },
  legend: { flexDirection: "row", gap: 14, paddingTop: 6 },
  mark: { flexDirection: "row", alignItems: "center", gap: 7 },
  now: { width: 2, height: 12, backgroundColor: colors.text },
  diamond: { width: 8, height: 8, borderRadius: 2, transform: [{ rotate: "45deg" }] },
  action: { paddingTop: 16 },
  description: { paddingTop: 14, paddingHorizontal: 4, paddingBottom: 2 },
  stats: { flexDirection: "row", flexWrap: "wrap", marginTop: 12, overflow: "hidden" },
  stat: { width: "50%", paddingTop: 14, paddingHorizontal: 16, paddingBottom: 13 },
  left: { ...LINE, borderRightWidth: StyleSheet.hairlineWidth },
  top: { ...LINE, borderBottomWidth: StyleSheet.hairlineWidth },
  value: { fontFamily: fonts.bold, fontSize: 24, lineHeight: 30, letterSpacing: -0.62, fontVariant: ["tabular-nums"] },
  chips: { paddingBottom: 12 },
  hint: { paddingHorizontal: 4 },
  above: { paddingBottom: 12 },
  group: { paddingBottom: 14 },
  groupHead: { flexDirection: "row", alignItems: "baseline", gap: 10, paddingHorizontal: 4, paddingBottom: 8 },
  groupName: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22 },
  series: { fontFamily: fonts.medium, paddingHorizontal: 4, paddingBottom: 10 },
  actions: { paddingTop: 24 },
});
