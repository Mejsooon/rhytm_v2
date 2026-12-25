import { StyleSheet, View } from "react-native";

import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import type { Project } from "@/features/projects/model";
import { hoursText } from "@/features/travel/model";

import { CardList, Row } from "~/components/card";
import { Chip, Chips, TimeWheel } from "~/components/choices";
import { Expandable, useFold } from "~/components/form-rows";
import type { SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { useBusy } from "~/data/use-busy";
import { MonthPicker } from "~/screens/calendar/month-picker";
import { DateTile, DeleteButton, Form, Quiet } from "~/screens/learn/look";
import { dateText } from "~/screens/learn/model";
import { dayName } from "~/screens/money/model";
import { blocksText, capital, clockText } from "~/screens/today/words";
import { colors } from "~/theme";

import { blockClash, type BlockDraft, blockProblem, MAX_DUE_DAYS, type Slot, takesTasks } from "./form-model";
import { Label } from "./look";
import { blockText, slotsOf } from "./model";
import { useProjects } from "./provider";

const LENGTHS = [60, 90, 120, 180];
const DAY_MIN = 1440;

// `onPick`: a place for a task that is still being written
type Props = { draft: BlockDraft; project: Project | undefined; change: (next: Partial<BlockDraft>) => void; close: () => void; onPick?: (slot: Slot) => void };
export const blockParts = (props: Props): SheetParts => ({ title: props.draft.edit ? "Zmień blok" : "Nowy blok", subtitle: props.project?.title, isTall: "fit", body: <BlockForm {...props} /> });
function BlockForm({ draft, project, change, close, onPick }: Props) {
  const { data, actions } = useProjects();
  const { open, toggle } = useFold();
  const { edit, date, startMin, endMin, taskIds } = draft;
  const { today, clock } = data;
  const { busy, hasFailed } = useBusy("projectBusy", null, true);
  if (!project) return <Quiet>Tego projektu już nie ma.</Quiet>;
  const problem = blockProblem(draft, data);
  const clash = busy && blockClash(draft, busy, clock);
  const minutes = endMin - startMin;
  const tasks = project.tasks.filter(({ id, status }) => status !== "done" || taskIds.includes(id));
  const save = () => void (onPick ? onPick({ date, startMin, endMin }) : edit ? actions.changeBlock(draft, project, data, close) : actions.addBlock(draft, project, data, close));
  return (
    <Form problem={problem} label={onPick ? "Wybierz ten blok" : edit ? "Zapisz blok" : "Dodaj blok"} onSave={save}>
      <CardList>
        <Expandable label="Dzień" value={capital(dayName(date, today))} isOpen={open === "day"} onToggle={toggle("day")}>
          <MonthPicker value={date} today={today} weekStart={data.weekStart} from={today} to={addDays(today, MAX_DUE_DAYS)} onChange={(day) => change({ date: day })} />
        </Expandable>
        <Expandable label="Od" value={clockText(startMin, clock)} isOpen={open === "from"} onToggle={toggle("from")}>
          {/* The length stays */}
          <TimeWheel value={startMin} onChange={(next) => change({ startMin: next, endMin: next + Math.max(15, minutes) })} />
        </Expandable>
        <Expandable label="Do" value={clockText(endMin, clock)} isOpen={open === "to"} onToggle={toggle("to")}>
          <TimeWheel hasEnd value={Math.min(DAY_MIN, endMin)} onChange={(next) => change({ endMin: next })} />
        </Expandable>
      </CardList>
      <Chips label="Długość">
        {LENGTHS.map((length) => (
          <Chip key={length} role="radio" isWhite label={hoursText(length)} isOn={length === minutes} onPress={() => change({ endMin: startMin + length })} />
        ))}
      </Chips>
      {busy && !problem && (
        <Txt variant="secondary" color={hasFailed ? colors.secondary : clash ? colors.warningText : colors.link} accessibilityLiveRegion="polite" style={styles.clash}>
          {hasFailed ? "Nie wiadomo, czy ta godzina jest wolna." : (clash ?? "Ta godzina jest wolna w Kalendarzu.")}
        </Txt>
      )}
      {!onPick && takesTasks(project.status) && tasks.length > 0 && (
        <>
          <Label>Zadania na ten blok</Label>
          <View style={styles.tasks}>
            {tasks.map(({ id, title }) => {
              const isOn = taskIds.includes(id);
              return <Chip key={id} isWhite label={title} isOn={isOn} onPress={() => change({ taskIds: isOn ? taskIds.filter((one) => one !== id) : [...taskIds, id] })} />;
            })}
          </View>
        </>
      )}
      {edit && <DeleteButton label="Usuń blok" onPress={() => actions.removeBlock(edit, project, data, close)} />}
    </Form>
  );
}

export const rescueParts = ({ project, today, close }: { project: Project | undefined; today: IsoDate; close: () => void }): SheetParts => ({ title: "Wolne godziny", isTall: "fit", ...(project?.due && { subtitle: `${project.title}, po 2 h przed ${dateText(project.due, today)}` }), body: project ? <Rescue project={project} close={close} /> : <Quiet>Tego projektu już nie ma.</Quiet> });
function Rescue({ project, close }: { project: Project; close: () => void }) {
  const { data, busy, hasBusyFailed, actions } = useProjects();
  const slots = slotsOf(project, busy, data.today);
  return (
    <Form problem={slots.length ? "" : hasBusyFailed ? "Nie udało się sprawdzić Kalendarza" : busy ? "Nie ma wolnych godzin przed terminem" : "Sprawdzam Kalendarz"} label={`Dodaj ${blocksText(slots.length)}`} onSave={() => void actions.planBlocks(project, slots, data.today, close)}>
      {slots.length > 0 && (
        <>
          <CardList inset={70}>
            {slots.map((slot) => (
              <Row key={slot.date} title={slot.title} detail={blockText(slot, data)} leading={<DateTile day={slot.date} />} />
            ))}
          </CardList>
          <Quiet>Każde zadanie dostaje swój blok. Godziny zmienisz potem w Kalendarzu.</Quiet>
        </>
      )}
    </Form>
  );
}

const styles = StyleSheet.create({ clash: { paddingHorizontal: 4 }, tasks: { flexDirection: "row", flexWrap: "wrap", gap: 8 } });
