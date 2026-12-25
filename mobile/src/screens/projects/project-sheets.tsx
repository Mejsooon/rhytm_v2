import { StyleSheet, View } from "react-native";

import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";

import { CardList } from "~/components/card";
import { Chip, ChipLine, Segments, TimeWheel } from "~/components/choices";
import { Field } from "~/components/field";
import { Expandable, useFold } from "~/components/form-rows";
import { Press } from "~/components/press";
import type { SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { Toggle } from "~/components/toggle";
import { useBusy } from "~/data/use-busy";
import { MonthPicker } from "~/screens/calendar/month-picker";
import { DeleteButton, Form, Go, LinkRow, LinkText, Quiet, TextArea, Weekdays } from "~/screens/learn/look";
import { dayName } from "~/screens/money/model";
import { StepRow } from "~/screens/settings/rows";
import { capital, clockText, tasksText } from "~/screens/today/words";
import { colors, fonts } from "~/theme";

import { dueLimits, MAX_DUE_DAYS, MAX_PLAN, type MilestoneDraft, milestoneProblem, type MilestoneRow, milestoneTasks, milestoneText, type ProjectDraft, readProject, seriesDetail, seriesOf, seriesText } from "./form-model";
import { Label } from "./look";
import { useProjects } from "./provider";

const NEW_STATES = [{ value: "plan" as const, label: "Na później" }, { value: "wip" as const, label: "Zaczynam teraz" }];
// A start or a milestone can be written down after the fact
const DAYS_BACK = 1095;

type Props = { draft: ProjectDraft; change: (next: Partial<ProjectDraft>) => void; close: () => void; onNewArea: () => void; onMilestone: (row: MilestoneRow | null) => void; onDelete: () => void };
export const projectParts = (props: Props): SheetParts => ({ title: props.draft.edit ? "Zmień projekt" : "Nowy projekt", isTall: "fit", body: <ProjectForm {...props} /> });

function ProjectForm({ draft, change, close, onNewArea, onMilestone, onDelete }: Props) {
  const { data, actions } = useProjects();
  const { open, setOpen, toggle } = useFold();
  const { edit, start, due, status, milestones, planHours, hasSeries } = draft;
  const { today, weekStart, clock } = data;
  const { busy, hasFailed } = useBusy("projectBusy", edit?.id ?? null, hasSeries);
  const series = hasSeries ? seriesOf(draft, busy, today) : null;
  const { problem, input } = readProject(draft, series);
  const summary = series && busy && series.days.length > 0 && problem !== "Blok kończy się po północy" ? seriesText(draft, series, busy, data) : null;
  const limits = dueLimits(draft, today);
  const day = (value: IsoDate | null, none: string) => (value ? capital(dayName(value, today)) : none);
  const save = () => void (edit ? actions.changeProject(edit, { kind: "edit", values: input }, `Zapisano: ${input.title}`, close) : actions.addProject(input, close));
  const clear = (label: string, next: Partial<ProjectDraft>) => (
    <View style={styles.clear}>
      <LinkText
        label={label}
        onPress={() => {
          change(next);
          setOpen(null);
        }}
      />
    </View>
  );
  return (
    <Form problem={problem} label={edit ? "Zapisz zmiany" : "Dodaj projekt"} onSave={save}>
      <Field isTitle label="Nazwa projektu" placeholder="Nazwa projektu" value={draft.title} onChange={(title) => change({ title })} maxLength={120} returnKeyType="done" />
      <ChipLine label="Obszar" first={data.areas.findIndex(({ id }) => id === draft.areaId)}>
        {[
          ...data.areas.map(({ id, name }) => <Chip key={id} role="radio" isWhite label={name} isOn={id === draft.areaId} onPress={() => change({ areaId: id })} />),
          <Chip key="new" isWhite isGreen label="Nowy" accessibilityLabel="Nowy obszar" onPress={onNewArea} />,
        ]}
      </ChipLine>
      {!edit && <Segments label="Kiedy" options={NEW_STATES} value={status === "wip" ? "wip" : "plan"} onChange={(next) => change({ status: next })} />}
      <CardList>
        <Expandable label="Start" value={day(start, "Bez daty")} isOpen={open === "start"} onToggle={toggle("start")}>
          <MonthPicker value={start} today={today} weekStart={weekStart} from={addDays(today, -DAYS_BACK)} to={due ?? addDays(today, MAX_DUE_DAYS)} onChange={(next) => change({ start: next })} />
          {start && clear("Wyczyść start", { start: null })}
        </Expandable>
        <Expandable label="Termin" value={day(due, "Bez terminu")} isOpen={open === "due"} onToggle={toggle("due")}>
          <MonthPicker value={due} today={today} weekStart={weekStart} from={limits.from} to={limits.to} onChange={(next) => change({ due: next })} />
          {due && clear("Usuń termin", { due: null })}
        </Expandable>
      </CardList>
      <Label>Kamienie</Label>
      <CardList>
        {[
          ...milestones.map((row) => (
            <Press key={row.key} accessibilityLabel={`Zmień kamień: ${row.name}, ${milestoneText(row, today)}`} onPress={() => onMilestone(row)} style={styles.milestone}>
              <Txt style={styles.grow}>{row.name}</Txt>
              <Txt variant="secondary" color={colors.secondary}>
                {milestoneText(row, today)}
              </Txt>
              <Go />
            </Press>
          )),
          <LinkRow key="new" label="Dodaj kamień" onPress={() => onMilestone(null)} />,
        ]}
      </CardList>
      <CardList>
        <StepRow title="Plan na tydzień" value={`${planHours} h`} canLess={planHours > 1} canMore={planHours < MAX_PLAN} onLess={() => change({ planHours: planHours - 1 })} onMore={() => change({ planHours: planHours + 1 })} />
        {status !== "done" && <Toggle inCard label="Stałe godziny" detail={seriesDetail(draft)} isOn={hasSeries} onChange={(isOn) => change({ hasSeries: isOn })} />}
      </CardList>
      {hasSeries && !series && <Quiet>Sprawdzam, co masz w Kalendarzu.</Quiet>}
      {series && (
        <>
          <Weekdays days={series.days} onChange={(days) => change({ series: { ...series, days } })} />
          <CardList>
            <Expandable label="Godzina" value={clockText(series.startMin, clock)} isOpen={open === "hour"} onToggle={toggle("hour")}>
              <TimeWheel value={series.startMin} onChange={(startMin) => change({ series: { ...series, startMin } })} />
            </Expandable>
          </CardList>
          {summary && (
            <View accessibilityLiveRegion="polite" style={styles.summary}>
              <Txt style={styles.medium}>{summary.text}</Txt>
              <Txt variant="secondary" color={hasFailed ? colors.secondary : summary.clash ? colors.warningText : colors.link}>
                {hasFailed ? "Nie wiadomo, czy ta godzina jest wolna." : (summary.clash ?? "Ta godzina jest wolna w Kalendarzu.")}
              </Txt>
            </View>
          )}
        </>
      )}
      <Field label="Repozytorium albo link" placeholder="Repozytorium albo link" value={draft.repo} onChange={(repo) => change({ repo })} maxLength={500} autoCapitalize="none" autoCorrect={false} returnKeyType="done" />
      <TextArea label="Opis" placeholder="Opis" rows={2} value={draft.description} maxLength={2000} onChange={(description) => change({ description })} />
      {edit && <DeleteButton label="Usuń projekt" onPress={onDelete} />}
    </Form>
  );
}

type MilestoneProps = { draft: MilestoneDraft; entry: ProjectDraft; change: (next: Partial<MilestoneDraft>) => void; onSave: () => void; onRemove: () => void };
export const milestoneParts = (props: MilestoneProps): SheetParts => ({ title: props.draft.at ? "Zmień kamień" : "Nowy kamień", subtitle: "Etap projektu z własnym terminem.", isTall: "fit", body: <MilestoneForm {...props} /> });
function MilestoneForm({ draft, entry, change, onSave, onRemove }: MilestoneProps) {
  const { data } = useProjects();
  const { open, toggle } = useFold(draft.at || draft.to ? null : "to");
  const { today, weekStart } = data;
  const { at, from, to } = draft;
  const count = milestoneTasks(entry, at);
  const first = entry.start ?? addDays(today, -DAYS_BACK);
  const last = entry.due ?? addDays(today, MAX_DUE_DAYS);
  const day = (value: IsoDate | null) => (value ? capital(dayName(value, today)) : "Wybierz");
  return (
    <Form problem={milestoneProblem(draft)} label={at ? "Zapisz kamień" : "Dodaj kamień"} onSave={onSave}>
      <Field isTitle label="Nazwa kamienia" placeholder="Nazwa, np. Pierwsza wersja" value={draft.name} onChange={(name) => change({ name })} maxLength={80} returnKeyType="done" />
      <CardList>
        <Expandable label="Od kiedy" value={day(from)} isOpen={open === "from"} onToggle={toggle("from")}>
          <MonthPicker value={from} today={today} weekStart={weekStart} from={first} to={last} onChange={(next) => change({ from: next, ...(to && to < next && { to: next }) })} />
        </Expandable>
        <Expandable label="Do kiedy" value={day(to)} isOpen={open === "to"} onToggle={toggle("to")}>
          <MonthPicker value={to} today={today} weekStart={weekStart} from={from ?? first} to={last} onChange={(next) => change({ to: next })} />
        </Expandable>
      </CardList>
      {at !== null && count > 0 && <Quiet>{`Ten kamień ma ${tasksText(count)}. Przenieś je, zanim go usuniesz.`}</Quiet>}
      {at !== null && count === 0 && <DeleteButton label="Usuń kamień" onPress={onRemove} />}
    </Form>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  medium: { fontFamily: fonts.medium },
  clear: { paddingHorizontal: 12, paddingBottom: 12 },
  milestone: { minHeight: 54, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16 },
  summary: { paddingHorizontal: 4, gap: 2 },
});
