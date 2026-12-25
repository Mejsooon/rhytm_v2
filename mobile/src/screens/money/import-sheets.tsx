import { randomUUID } from "expo-crypto";
import FileUp from "lucide-react-native/icons/file-up";
import { useMemo, useState } from "react";
import { FlatList, ScrollView, StyleSheet, View } from "react-native";

import type { ImportRow, SkippedRow } from "@/features/money/statement";
import type { PhoneMoney } from "@/features/phone/contract";

import { run } from "~/auth/session";
import { Button } from "~/components/button";
import { Card, CardList } from "~/components/card";
import { CheckMark, Chip, ChipLine } from "~/components/choices";
import { Press } from "~/components/press";
import { Choices, SelectField } from "~/components/select";
import type { SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { Toggle } from "~/components/toggle";
import { SAVE_ERROR } from "~/data/use-send";
import { colors, fonts, radius } from "~/theme";
import { type PickedFile, pickFile } from "~/utils/pick-file";

import { formStyles } from "./amount-form";
import {
  chosenRows,
  columnOptions,
  columnsLabel,
  columnsOf,
  doneText,
  fieldOptions,
  loadStatement,
  loadSubsFile,
  mapColumn,
  noRowsText,
  preview,
  rangeOf,
  readRows,
  type ReadStatement,
  readSubs,
  rowsLabel,
  rowText,
  sampleOf,
  skippedRowText,
  skippedText,
  type StatementDraft,
  type SubsDraft,
  savedText,
  summary,
  targetOptions,
} from "./import-model";
import { Amount } from "./look";
import { useMoney } from "./provider";

type StatementProps = {
  draft: StatementDraft;
  data: PhoneMoney;
  change: (next: Partial<StatementDraft>) => void;
  // Gets the day of the newest saved row
  onSaved: (day: string) => void;
  onFixBalance: () => void;
};

export function statementParts(props: StatementProps): SheetParts {
  const { step, accountId } = props.draft;
  const account = props.data.accounts.find(({ id }) => id === accountId)?.name ?? "";
  const about = { 1: "Plik CSV z historią konta, pobrany z banku.", 2: "Sprawdź konto i kolumny rozpoznane w pliku.", 3: `Zaznaczone wiersze zapiszą się jako transakcje konta „${account}”.` }[step];
  return { title: "Importuj wyciąg", subtitle: `Krok ${step} z 3. ${about}`, isTall: "fit", body: <Statement key="statement" {...props} /> };
}

function Statement({ draft, data, change, onSaved, onFixBalance }: StatementProps) {
  const { actions } = useMoney();
  const { step, error, file, columns, today, accountId, picks, importId } = draft;
  const read = useMemo(() => readRows({ file, columns, today }, data.currency), [file, columns, today, data.currency]);
  const [isChecking, setChecking] = useState(false);
  const [isSaving, setSaving] = useState(false);
  if (step === 1) return <FilePick limits="z aplikacji Pliki, do 1 MB i 2 000 wierszy" note="Nic się nie zapisze przed podglądem." error={error} onPick={async (picked) => change(await loadStatement(picked))} />;

  const { rows } = read;
  if (step === 2) {
    const compare = async () => {
      setChecking(true);
      const answer = await run("knownTransactions", ...rangeOf(rows)).finally(() => setChecking(false));
      if (!answer.ok) return change({ error: answer.code === "offline" ? "Do tego potrzebujesz internetu." : SAVE_ERROR });
      if (!("result" in answer)) return;
      if (!answer.result.ok) return change({ error: answer.result.message });
      // The account and the columns could have been changed while it was checked
      change({ step: 3, error: "", accountId, columns, importId: randomUUID(), ...preview(rows, answer.result.known, draft, data) });
    };
    return (
      <>
        <StatementColumns draft={draft} data={data} read={read} isWaiting={isChecking} change={change} />
        <Footer label={isChecking ? "Sprawdzam…" : "Dalej"} disabled={rows.length === 0 || isChecking} isWaiting={isChecking} onBack={() => change({ step: 1, error: "" })} onPress={() => void compare()} />
      </>
    );
  }
  const { on, lines } = summary(rows, draft, data);
  const save = () => {
    const chosen = chosenRows(rows, picks);
    setSaving(true);
    void actions.importStatement(accountId, chosen, importId, () => onSaved(rangeOf(chosen)[1]), onFixBalance).finally(() => setSaving(false));
  };
  return (
    <>
      <StatementRows draft={draft} data={data} read={read} lines={lines} change={change} />
      <Footer label={on === 0 ? "Zaznacz wiersze" : `Importuj ${savedText(on)}`} disabled={on === 0 || isSaving} onBack={() => change({ step: 2 })} onPress={save} />
    </>
  );
}

const COLUMNS = [
  { key: "date", label: "Data" },
  { key: "description", label: "Opis" },
  { key: "amount", label: "Kwota" },
] as const;

function StatementColumns({ draft, data, read, isWaiting, change }: Pick<StatementProps, "draft" | "data" | "change"> & { read: ReadStatement; isWaiting: boolean }) {
  const { file, columns, accountId, error } = draft;
  const [open, setOpen] = useState<string | null>(null);
  if (!file) return null;
  const options = columnOptions(file.statement);
  const note = skippedText(read);
  return (
    <ScrollView style={formStyles.scroll} contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
      <FileRow name={file.name} detail={rowsLabel(file.statement.rows.length)} disabled={isWaiting} onChange={() => change({ step: 1, error: "" })} />
      <Label>Konto</Label>
      <ChipLine label="Konto">
        {data.accounts
          .filter(({ archived }) => !archived)
          .map(({ id, name }) => (
            <Chip key={id} role="radio" isWhite label={name} isOn={id === accountId} onPress={() => change({ accountId: id })} />
          ))}
      </ChipLine>
      <Label>Kolumny</Label>
      <CardList>
        {COLUMNS.map(({ key, label }) => (
          <SelectRow
            key={key}
            title={label}
            label={`Kolumna: ${label}`}
            width={210}
            options={options}
            value={columns[key]}
            none="Wybierz kolumnę"
            isOpen={open === key}
            onToggle={() => setOpen(open === key ? null : key)}
            onPick={(column) => {
              setOpen(null);
              change({ columns: { ...columns, [key]: column }, error: "" });
            }}
          />
        ))}
      </CardList>
      <Label>Tak to odczytujemy</Label>
      <CardList>
        {sampleOf(read, file.statement, columns).map(({ title, date, amount }, i) => (
          <PlainRow key={i} title={title} detail={date} value={amount} />
        ))}
      </CardList>
      {read.rows.length === 0 ? <Problem text={noRowsText(read)} /> : note && <Note>{note}</Note>}
      {error !== "" && <Problem text={error} />}
    </ScrollView>
  );
}

type Item = { kind: "row"; row: ImportRow; i: number } | { kind: "head" } | { kind: "skipped"; row: SkippedRow; i: number };

// A list and not a scroll view: a statement can have 2000 rows
function StatementRows({ draft, data, read: { rows, skipped }, lines, change }: Pick<StatementProps, "draft" | "data" | "change"> & { read: ReadStatement; lines: { label: string; value: string }[] }) {
  const { picks, matches, accountId, today } = draft;
  const [open, setOpen] = useState<number | null>(null);
  const items = useMemo<Item[]>(
    () => [...rows.map((row, i) => ({ kind: "row" as const, row, i })), ...(skipped.length > 0 ? [{ kind: "head" as const }] : []), ...skipped.map((row, i) => ({ kind: "skipped" as const, row, i }))],
    [rows, skipped],
  );
  const pick = (i: number, next: Partial<StatementDraft["picks"][number]>) => {
    setOpen(null);
    change({ picks: picks.map((one, j) => (i === j ? { ...one, ...next } : one)) });
  };
  const renderItem = ({ item }: { item: Item }) => {
    if (item.kind === "head")
      return (
        <View style={styles.skippedHead}>
          <Label>{`Pominięte, ${skipped.length}`}</Label>
        </View>
      );
    const { i } = item;
    if (item.kind === "skipped") {
      const { title, detail, value } = skippedRowText(item.row, today, data.currency);
      return (
        <Piece isFirst={i === 0} isLast={i === skipped.length - 1} inset={16}>
          <PlainRow title={title} detail={detail} value={value} isGray />
        </Piece>
      );
    }
    const { row } = item;
    const { isOn, target } = picks[i];
    const { day, reason, value } = rowText(row, matches[i], data, today);
    const options = targetOptions(row.amount > 0, accountId, data);
    return (
      <Piece isFirst={i === 0} isLast={i === rows.length - 1} inset={58}>
        <Press accessibilityRole="checkbox" accessibilityLabel={[row.description, day, value, reason].filter(Boolean).join(", ")} accessibilityState={{ checked: isOn }} onPress={() => pick(i, { isOn: !isOn })} style={styles.row}>
          <CheckMark isOn={isOn} />
          <View style={styles.grow}>
            <Txt>{row.description}</Txt>
            <Txt variant="secondary" color={colors.secondary}>
              {day}
              {reason && <Txt variant="secondary" color={colors.now}>{`, ${reason}`}</Txt>}
            </Txt>
          </View>
          <Amount color={row.amount > 0 ? "#15713a" : isOn ? undefined : colors.secondary}>{value}</Amount>
        </Press>
        {isOn && (
          <View style={styles.target}>
            <SelectField label={`Kategoria: ${row.description}`} value={options.find((option) => option.value === target)?.label ?? ""} isOpen={open === i} onPress={() => setOpen(open === i ? null : i)} />
          </View>
        )}
        {isOn && open === i && (
          <View style={styles.targets}>
            <Choices label="Kategoria" options={options} value={target} onPick={(next) => pick(i, { target: next })} />
          </View>
        )}
      </Piece>
    );
  };
  return (
    <FlatList
      data={items}
      renderItem={renderItem}
      keyExtractor={(item) => (item.kind === "head" ? "head" : `${item.kind} ${item.i}`)}
      extraData={[picks, open]}
      style={formStyles.scroll}
      contentContainerStyle={styles.list}
      showsVerticalScrollIndicator={false}
      ListFooterComponent={
        <View accessibilityLiveRegion="polite" style={styles.sums}>
          <CardList>
            {lines.map(({ label, value }) => (
              <View key={label} accessible style={styles.sum}>
                <Txt style={styles.grow}>{label}</Txt>
                <Amount>{value}</Amount>
              </View>
            ))}
          </CardList>
        </View>
      }
    />
  );
}

type SubsProps = { draft: SubsDraft; change: (next: Partial<SubsDraft>) => void; close: () => void };

export function subsImportParts(props: SubsProps): SheetParts {
  const { step } = props.draft;
  const about = { 1: "Pierwszy wiersz pliku to nazwy kolumn.", 2: "Sprawdź, co jest w której kolumnie.", 3: "Gotowe." }[step];
  return { title: "Importuj z CSV", subtitle: `Krok ${step} z 3. ${about}`, isTall: "fit", body: <SubsImport key="subs" {...props} /> };
}

function SubsImport({ draft, change, close }: SubsProps) {
  const { data, actions } = useMoney();
  const { step, error, file, mapping, skipsKnown, done } = draft;
  const [open, setOpen] = useState<number | null>(null);
  const [isSaving, setSaving] = useState(false);
  const read = useMemo(() => readSubs({ file, mapping, skipsKnown }, data, randomUUID), [file, mapping, skipsKnown, data]);
  if (step === 1) return <FilePick limits="z aplikacji Pliki, UTF-8, do 5 000 wierszy" error={error} onPick={async (picked) => change(await loadSubsFile(picked, data))} />;

  if (step === 3 && done)
    return (
      <>
        <View style={styles.body}>
          <Card accessibilityLiveRegion="polite" style={styles.done}>
            <Txt variant="sheetTitle">{`Zaimportowano ${rowsLabel(done.count)}`}</Txt>
            {doneText(done) !== "" && (
              <Txt color={colors.secondary} style={styles.doneText}>
                {doneText(done)}
              </Txt>
            )}
          </Card>
        </View>
        <View style={styles.footer}>
          <Button kind="quiet" label="Cofnij import" onPress={() => void actions.undoSubsImport(done.rowIds, done.options, close)} containerStyle={styles.grow} />
          <Button label="Gotowe" onPress={close} containerStyle={styles.grow} />
        </View>
      </>
    );

  const { toSave, newOptions, hasName, note, skipped, unused } = read;
  const options = fieldOptions(data);
  const save = () => {
    setSaving(true);
    const ids = Object.fromEntries(Object.entries(newOptions).map(([field, added]) => [field, added.map(({ id }) => id)]));
    void actions.importSubs(read, (rowIds) => change({ step: 3, done: { rowIds, options: ids, count: rowIds.length, skipped, unused } })).finally(() => setSaving(false));
  };
  return (
    <>
      <ScrollView style={formStyles.scroll} contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        {file && <FileRow name={file.name} detail={`${rowsLabel(file.rows.length)}, ${columnsLabel(file.header.length)}`} onChange={() => change({ step: 1, error: "" })} />}
        <Label>Kolumny</Label>
        <CardList>
          {columnsOf(draft).map(({ column, name, example, field }) => (
            <SelectRow
              key={column}
              title={name}
              detail={example}
              label={`Pole dla kolumny: ${name}`}
              width={178}
              options={options}
              value={field}
              isOpen={open === column}
              onToggle={() => setOpen(open === column ? null : column)}
              onPick={(next) => {
                setOpen(null);
                change({ mapping: mapColumn(mapping, column, next) });
              }}
            />
          ))}
        </CardList>
        <Card>
          <Toggle inCard label="Pomiń te, które już masz" detail={note} isOn={skipsKnown && hasName} disabled={!hasName} onChange={(isOn) => change({ skipsKnown: isOn })} />
        </Card>
      </ScrollView>
      <Footer label={toSave.length > 0 ? `Importuj ${rowsLabel(toSave.length)}` : "Nic nowego do dodania"} disabled={toSave.length === 0 || isSaving} onBack={() => change({ step: 1, error: "" })} onPress={save} />
    </>
  );
}

// ---- Parts of both

function FilePick({ limits, note, error, onPick }: { limits: string; note?: string; error: string; onPick: (file: PickedFile) => Promise<void> }) {
  const [failed, setFailed] = useState(false);
  const pick = async () => {
    setFailed(false);
    try {
      const file = await pickFile();
      if (file) await onPick(file);
    } catch {
      setFailed(true);
    }
  };
  const problem = failed ? "Nie udało się odczytać pliku." : error;
  return (
    <View style={styles.body}>
      <Card>
        <Press accessibilityLabel={`Wybierz plik CSV, ${limits}`} onPress={() => void pick()} style={styles.pick}>
          <FileUp size={26} color={colors.text} strokeWidth={1.75} />
          <Txt variant="bodyStrong">Wybierz plik CSV</Txt>
          <Txt variant="secondary" color={colors.secondary} style={styles.center}>
            {limits}
          </Txt>
        </Press>
      </Card>
      {problem !== "" && <Problem text={problem} />}
      {note && <Note>{note}</Note>}
      <View style={styles.pickEnd} />
    </View>
  );
}

const FileRow = ({ name, detail, disabled, onChange }: { name: string; detail: string; disabled?: boolean; onChange: () => void }) => (
  <Card style={styles.file}>
    <View style={styles.grow}>
      <Txt numberOfLines={1}>{name}</Txt>
      <Txt variant="secondary" color={colors.secondary}>
        {detail}
      </Txt>
    </View>
    <Press disabled={disabled} onPress={onChange} style={styles.fileChange}>
      <Txt color={colors.link} style={styles.link}>
        Zmień plik
      </Txt>
    </Press>
  </Card>
);

type SelectRowProps<Value> = { title: string; detail?: string; label: string; width: number; options: { value: Value; label: string }[]; value: Value; none?: string; isOpen: boolean; onToggle: () => void; onPick: (value: Value) => void };
function SelectRow<Value extends string | number>({ title, detail, label, width, options, value, none = "", isOpen, onToggle, onPick }: SelectRowProps<Value>) {
  return (
    <View>
      <View style={[styles.select, detail !== undefined && styles.selectTall]}>
        <View style={styles.grow}>
          <Txt>{title}</Txt>
          {detail !== undefined && (
            <Txt variant="secondary" color={colors.secondary} numberOfLines={1}>
              {detail}
            </Txt>
          )}
        </View>
        <SelectField label={label} value={options.find((option) => option.value === value)?.label ?? none} isOpen={isOpen} onPress={onToggle} containerStyle={{ width }} />
      </View>
      {isOpen && <Choices label={label} options={options} value={value} onPick={onPick} />}
    </View>
  );
}

const PlainRow = ({ title, detail, value, isGray }: { title: string; detail: string; value: string; isGray?: boolean }) => (
  <View accessible style={styles.plain}>
    <View style={styles.grow}>
      <Txt color={isGray ? colors.secondary : undefined}>{title}</Txt>
      <Txt variant="secondary" color={colors.secondary}>
        {detail}
      </Txt>
    </View>
    <Amount color={isGray ? colors.secondary : undefined}>{value}</Amount>
  </View>
);

// One row of a card that is drawn row by row
const Piece = ({ isFirst, isLast, inset, children }: { isFirst: boolean; isLast: boolean; inset: number; children: React.ReactNode }) => (
  <View style={[styles.piece, isFirst && styles.first, isLast && styles.last]}>
    {!isFirst && <View style={[styles.line, { left: inset }]} />}
    {children}
  </View>
);

const Label = ({ children }: { children: string }) => (
  <Txt accessibilityRole="header" color={colors.secondary} style={styles.label}>
    {children}
  </Txt>
);
const Note = ({ children }: { children: string }) => (
  <Txt variant="secondary" color={colors.secondary} style={styles.note}>
    {children}
  </Txt>
);
const Problem = ({ text }: { text: string }) => (
  <Txt variant="secondary" color={colors.danger} accessibilityRole="alert" style={styles.note}>
    {text}
  </Txt>
);

// `isWaiting`: the answer belongs to what is on the screen now, so nothing under it may change
const Footer = ({ label, disabled, isWaiting, onBack, onPress }: { label: string; disabled: boolean; isWaiting?: boolean; onBack: () => void; onPress: () => void }) => (
  <View style={styles.footer}>
    <Button kind="quiet" isNarrow label="Wstecz" disabled={isWaiting} onPress={onBack} />
    <Button label={label} disabled={disabled} onPress={onPress} containerStyle={styles.grow} />
  </View>
);

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  body: { paddingHorizontal: 16, paddingBottom: 12, gap: 14 },
  center: { textAlign: "center" },
  link: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 20 },
  pick: { minHeight: 132, padding: 16, gap: 6, alignItems: "center", justifyContent: "center" },
  pickEnd: { height: 6 },
  file: { minHeight: 60, flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 20, paddingLeft: 16, paddingRight: 8, paddingVertical: 9 },
  fileChange: { height: 44, paddingHorizontal: 10, justifyContent: "center" },
  label: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20, paddingTop: 4, paddingHorizontal: 4, marginBottom: -6 },
  note: { paddingHorizontal: 4 },
  select: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 6, paddingRight: 8, paddingLeft: 16 },
  selectTall: { minHeight: 60 },
  plain: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 9 },
  list: { paddingHorizontal: 16, paddingBottom: 12 },
  piece: { backgroundColor: colors.card },
  first: { borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card },
  last: { borderBottomLeftRadius: radius.card, borderBottomRightRadius: radius.card },
  line: { position: "absolute", top: 0, right: 16, height: StyleSheet.hairlineWidth, backgroundColor: colors.line, zIndex: 1 },
  row: { minHeight: 60, flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 16, paddingVertical: 9 },
  target: { paddingLeft: 56, paddingRight: 16, paddingBottom: 12 },
  targets: { paddingLeft: 28, paddingBottom: 6 },
  skippedHead: { paddingTop: 14, paddingBottom: 14 },
  sums: { paddingTop: 14 },
  sum: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16 },
  done: { paddingHorizontal: 16, paddingVertical: 20 },
  doneText: { fontSize: 15, lineHeight: 21, paddingTop: 4 },
  footer: { flexDirection: "row", gap: 10, paddingTop: 10, paddingHorizontal: 16, paddingBottom: 18 },
});
