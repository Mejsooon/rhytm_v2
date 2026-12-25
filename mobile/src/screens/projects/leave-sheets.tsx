import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";

import type { IsoDate } from "@/components/controls/calendar-math";
import type { ProjectHistory } from "@/features/phone/projects";
import type { Project } from "@/features/projects/model";
import { plPlural } from "@/features/sport/model";
import { hoursText } from "@/features/travel/model";

import { run } from "~/auth/session";
import { Button } from "~/components/button";
import { Card, CardList, Row } from "~/components/card";
import { RadioMark } from "~/components/choices";
import type { SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { Failed } from "~/screens/habits/provider";
import { Bar, DateTile, Quiet } from "~/screens/learn/look";
import { dayName } from "~/screens/money/model";
import { blocksText } from "~/screens/today/words";
import { colors } from "~/theme";

import { type LeaveDraft, leaveText } from "./form-model";
import { Label } from "./look";
import { blockText, colorOf, logText, timeRows } from "./model";
import { useProjects } from "./provider";

type LeaveProps = { draft: LeaveDraft; today: IsoDate; change: (next: Partial<LeaveDraft>) => void; onSave: () => void };
export function leaveParts(props: LeaveProps): SheetParts {
  const { title, subtitle } = leaveText(props.draft, props.today);
  return { title, subtitle, body: <Leave {...props} /> };
}
function Leave({ draft, today, change, onSave }: LeaveProps) {
  const { closeOpen, removeCalendar, to } = draft;
  const { asksTasks, tasks, calendar, keepCalendar, note, button } = leaveText(draft, today);
  return (
    <>
      {asksTasks && (
        <>
          <Label>Otwarte zadania</Label>
          <Choice
            label="Otwarte zadania"
            isSecond={closeOpen}
            options={[
              { title: "Zostaw jako pominięte", detail: tasks.keep },
              { title: "Oznacz jako zrobione", detail: tasks.close },
            ]}
            onPick={(isSecond) => change({ closeOpen: isSecond })}
          />
        </>
      )}
      {calendar > 0 && (
        <>
          <Label>{`${blocksText(calendar)} z Kalendarza`}</Label>
          <Choice
            label="Bloki z Kalendarza"
            isSecond={removeCalendar}
            options={[
              { title: "Zostaw w Kalendarzu", detail: keepCalendar },
              { title: "Usuń z Kalendarza", detail: "minione zostaną" },
            ]}
            onPick={(isSecond) => change({ removeCalendar: isSecond })}
          />
        </>
      )}
      {note !== "" && <Quiet>{note}</Quiet>}
      <Button isDanger={to === "delete"} label={button} onPress={onSave} />
    </>
  );
}
const Choice = ({ label, isSecond, options, onPick }: { label: string; isSecond: boolean; options: { title: string; detail: string }[]; onPick: (isSecond: boolean) => void }) => (
  <View accessibilityRole="radiogroup" accessibilityLabel={label}>
    <CardList>
      {options.map(({ title, detail }, i) => {
        const isOn = isSecond === (i === 1);
        return <Row key={title} title={title} detail={detail} accessibilityRole="radio" accessibilityState={{ checked: isOn }} trailing={<RadioMark isOn={isOn} />} onPress={() => onPick(i === 1)} />;
      })}
    </CardList>
  </View>
);

// The user's own tasks, which are not the project's
export const lostParts = ({ count, onBack, onSave }: { count: number; onBack: () => void; onSave: () => void }): SheetParts => ({
  title: "Usunąć też Twoje zadania?",
  subtitle: `Z Kalendarza ${plPlural(count, "zniknie", "znikną", "zniknie").replace(/^\d+ /, "")} ${plPlural(count, "zadanie wpisane", "zadania wpisane", "zadań wpisanych")} do bloków tego projektu.`,
  body: (
    <View style={styles.buttons}>
      <Button isDanger label="Zapisz i usuń zadania" onPress={onSave} />
      <Button kind="quiet" label="Wróć" onPress={onBack} />
    </View>
  ),
});

export const historyParts = ({ name, project }: { name: "time" | "log"; project: Project | undefined }): SheetParts => ({
  title: name === "time" ? "Czas" : "Dziennik",
  subtitle: project?.title,
  isTall: "fit",
  body: project ? <History key={`${name}:${project.id}`} name={name} project={project} /> : <Quiet>Tego projektu już nie ma.</Quiet>,
});
function History({ name, project }: { name: "time" | "log"; project: Project }) {
  const [history, setHistory] = useState<ProjectHistory | "failed" | null>(null);
  const [asked, setAsked] = useState(0);
  const { id } = project;
  useEffect(() => {
    let isLeft = false;
    void run("projectHistory", id).then((answer) => !isLeft && setHistory(answer.ok && "result" in answer ? answer.result : "failed"));
    return () => {
      isLeft = true;
    };
  }, [id, asked]);
  if (history === "failed")
    return (
      <View style={styles.body}>
        <Failed
          what={name === "time" ? "czasu" : "dziennika"}
          onRetry={() => {
            setHistory(null);
            setAsked((n) => n + 1);
          }}
        />
      </View>
    );
  if (!history) return <Quiet style={styles.body}>Wczytuję.</Quiet>;
  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
      {name === "time" ? <Time project={project} weeks={history.weeks} /> : <Log log={history.log} />}
    </ScrollView>
  );
}

function Time({ project, weeks }: { project: Project; weeks: Project["weeks"] }) {
  const { data } = useProjects();
  return (
    <>
      <Card style={styles.weeks}>
        {timeRows(project, weeks).map(({ from, title, text, part }) => (
          <View key={from} style={styles.week}>
            <View style={styles.weekText}>
              <Txt>{title}</Txt>
              <Txt variant="secondary" color={colors.secondary}>
                {text}
              </Txt>
            </View>
            <Bar part={part} color={colorOf(project)} style={styles.weekBar} />
          </View>
        ))}
      </Card>
      <Label>Zrobione w tym tygodniu</Label>
      {project.doneWeek.length === 0 ? (
        <Txt color={colors.secondary} style={styles.none}>
          Jeszcze nic.
        </Txt>
      ) : (
        <CardList inset={70}>
          {project.doneWeek.map((block) => (
            <Row
              key={block.key}
              title={block.title}
              detail={blockText(block, data)}
              leading={<DateTile day={block.date} />}
              trailing={
                <Txt variant="secondary" color={colors.secondary}>
                  {hoursText(block.endMin - block.startMin)}
                </Txt>
              }
            />
          ))}
        </CardList>
      )}
    </>
  );
}

function Log({ log }: { log: Project["log"] }) {
  const { data } = useProjects();
  if (log.length === 0)
    return (
      <Txt color={colors.secondary} style={styles.none}>
        Jeszcze nic się nie wydarzyło.
      </Txt>
    );
  return (
    <CardList>
      {log.map(({ day, text }, i) => (
        <Row
          key={i}
          isPlain
          title={logText(text)}
          trailing={
            <Txt variant="secondary" color={colors.secondary}>
              {dayName(day, data.today)}
            </Txt>
          }
        />
      ))}
    </CardList>
  );
}

const styles = StyleSheet.create({
  buttons: { gap: 10 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  body: { paddingHorizontal: 16, paddingBottom: 20, gap: 14 },
  weeks: { paddingTop: 6, paddingHorizontal: 16, paddingBottom: 10 },
  week: { paddingTop: 8, paddingBottom: 4 },
  weekText: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: 10 },
  weekBar: { marginTop: 7, marginBottom: 6 },
  none: { paddingHorizontal: 4 },
});
