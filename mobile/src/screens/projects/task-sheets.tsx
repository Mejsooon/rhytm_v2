import CircleCheck from "lucide-react-native/icons/circle-check";
import FolderKanban from "lucide-react-native/icons/folder-kanban";
import { StyleSheet, View } from "react-native";

import type { Priority, Project, TaskStatus } from "@/features/projects/model";

import { CardList } from "~/components/card";
import { Chip, ChipLine, Segments } from "~/components/choices";
import { Field } from "~/components/field";
import { Expandable, useFold } from "~/components/form-rows";
import type { SheetParts } from "~/components/sheet";
import { MonthPicker } from "~/screens/calendar/month-picker";
import { DeleteButton, Form, LinkText, TextArea } from "~/screens/learn/look";
import { AddRow } from "~/screens/learn/small-sheets";
import { dayName } from "~/screens/money/model";
import { capital } from "~/screens/today/words";
import { colors } from "~/theme";

import { canPlanBlock, dueLimits, newTask, placesOf, readTask, type TaskDraft } from "./form-model";
import { Label } from "./look";
import { colorOf } from "./model";
import { useProjects } from "./provider";

export const addParts = ({ onTask, onProject }: { onTask: () => void; onProject: () => void }): SheetParts => ({
  title: "Dodaj",
  body: (
    <CardList inset={66}>
      <AddRow Icon={CircleCheck} title="Zadanie" detail="do istniejącego projektu" background="#e4efe6" color={colors.greenDark} onPress={onTask} />
      <AddRow Icon={FolderKanban} title="Projekt" detail="termin, kamienie i stałe godziny" background="#e2e8f7" color="#2b437f" onPress={onProject} />
    </CardList>
  ),
});

const STATUSES: { value: TaskStatus; label: string }[] = [{ value: "todo", label: "Do zrobienia" }, { value: "doing", label: "W toku" }, { value: "done", label: "Zrobione" }];
const PRIORITIES: { value: Priority; label: string }[] = [{ value: "lo", label: "Niski" }, { value: "mid", label: "Średni" }, { value: "hi", label: "Wysoki" }];

type Props = { draft: TaskDraft; project: Project | undefined; change: (next: Partial<TaskDraft>) => void; close: () => void; onNewBlock: () => void };
export const taskParts = (props: Props): SheetParts => ({ title: props.draft.edit ? "Zadanie" : "Nowe zadanie", subtitle: props.draft.isFixed ? props.project?.title : undefined, isTall: "fit", body: <TaskForm {...props} /> });

function TaskForm({ draft, project, change, close, onNewBlock }: Props) {
  const { data, actions } = useProjects();
  const { open, setOpen, toggle } = useFold();
  const { edit, isFixed, milestoneId, status, priority, due, place } = draft;
  const { problem, input } = readTask(draft, project);
  const projects = data.projects.filter((one) => one.status !== "done");
  const milestones = project?.milestones ?? [];
  const places = project ? placesOf(draft, project, data) : [];
  const limits = dueLimits({ start: project?.start ?? null, edit: null }, data.today);
  return (
    <Form problem={problem} label={edit ? "Zapisz zmiany" : "Dodaj zadanie"} onSave={() => void actions.saveTask(input, close)}>
      <Field isTitle label="Co jest do zrobienia?" placeholder="Co jest do zrobienia?" value={draft.title} onChange={(title) => change({ title })} maxLength={200} returnKeyType="done" />
      {!isFixed && (
        <>
          <Label>Projekt</Label>
          <ChipLine label="Projekt" first={projects.findIndex(({ id }) => id === draft.projectId)}>
            {projects.map((one) => (
              // The milestone and the block belong to a project
              <Chip key={one.id} role="radio" isWhite label={one.title} dot={colorOf(one)} isOn={one.id === draft.projectId} onPress={() => change({ projectId: one.id, milestoneId: newTask(one, data.today, false).milestoneId, place: "none", slot: null })} />
            ))}
          </ChipLine>
        </>
      )}
      {milestones.length > 0 && (
        <>
          <Label>Kamień</Label>
          <ChipLine label="Kamień" first={milestones.findIndex(({ id }) => id === milestoneId)}>
            {[...milestones, { id: null, name: "Bez kamienia" }].map(({ id, name }) => (
              <Chip key={id} role="radio" isWhite label={name} isOn={id === milestoneId} onPress={() => change({ milestoneId: id })} />
            ))}
          </ChipLine>
        </>
      )}
      <Segments label="Stan" options={STATUSES} value={status} onChange={(next) => change({ status: next })} />
      <CardList>
        <Expandable label="Termin" value={due ? capital(dayName(due, data.today)) : "Bez terminu"} isOpen={open === "due"} onToggle={toggle("due")}>
          <MonthPicker value={due} today={data.today} weekStart={data.weekStart} from={limits.from} to={project?.due && project.due >= limits.from ? project.due : limits.to} onChange={(day) => change({ due: day })} />
          {due && (
            <View style={styles.clear}>
              <LinkText
                label="Usuń termin"
                onPress={() => {
                  change({ due: null });
                  setOpen(null);
                }}
              />
            </View>
          )}
        </Expandable>
      </CardList>
      <Label>Ważność</Label>
      <Segments label="Ważność" options={PRIORITIES} value={priority} onChange={(next) => change({ priority: next })} />
      {project && canPlanBlock(project.status) && status !== "done" && (
        <>
          <Label>Blok w Kalendarzu</Label>
          <ChipLine label="Blok w Kalendarzu" first={places.findIndex(({ value }) => value === place)}>
            {places.map(({ value, label }) => (
              <Chip key={value} role="radio" isWhite label={label} isOn={value === place} onPress={() => (value === "new" ? onNewBlock() : change({ place: value }))} />
            ))}
          </ChipLine>
        </>
      )}
      <TextArea label="Notatka" placeholder="Notatka" rows={2} value={draft.note} maxLength={5000} onChange={(note) => change({ note })} />
      {edit && <DeleteButton label="Usuń zadanie" onPress={() => void actions.removeTask(edit, close)} />}
    </Form>
  );
}

const styles = StyleSheet.create({ clear: { paddingHorizontal: 12, paddingBottom: 12 } });
