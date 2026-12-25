import { StyleSheet, View } from "react-native";

import { type BookStatus, type LearnData } from "@/features/learn/model";

import { Button } from "~/components/button";
import { Card, CardList } from "~/components/card";
import { Chip, ChipLine } from "~/components/choices";
import { Field } from "~/components/field";
import { Expandable } from "~/components/form-rows";
import { Keypad } from "~/components/keypad";
import { Press } from "~/components/press";
import type { SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { MonthPicker } from "~/screens/calendar/month-picker";
import { Caret } from "~/screens/money/amount-form";
import { dayName } from "~/screens/money/model";
import { BigField } from "~/screens/sport/look";
import { capital } from "~/screens/today/words";
import { colors, fonts } from "~/theme";

import { useFold } from "./course-sheets";
import { type BookDraft, type FinishDraft, movePage, type PageDraft, readBook, readPage, typePage } from "./form-model";
import { Bar, BOOKS, DeleteButton, Form, Stars, TextArea } from "./look";
import { BOOK_FILTERS, challengeText, NO_GENRE, RATINGS } from "./model";
import { useLearn } from "./provider";

type Props<Draft> = { draft: Draft; change: (next: Partial<Draft>) => void; close: () => void };

const STATES = BOOK_FILTERS.filter((filter): filter is [BookStatus, string] => filter[0] !== "all");
const FIRST_DAY = "2000-01-01";
const NOTE_LENGTH = 5000;

type BookProps = Props<BookDraft> & { onRemoved: () => void; onNewGenre: () => void };
export const bookParts = (props: BookProps): SheetParts => ({ title: props.draft.edit ? "Zmień książkę" : "Nowa książka", isTall: "fit", body: <BookForm {...props} /> });

function BookForm({ draft, change, close, onRemoved, onNewGenre }: BookProps) {
  const { data, actions } = useLearn();
  const { edit, status, genreId } = draft;
  const read = readBook(draft);
  return (
    <Form problem={read.problem} label={edit ? "Zapisz zmiany" : "Dodaj książkę"} onSave={() => void (edit ? actions.editBook(edit, read.input, close) : actions.addBook(read.input, close))}>
      <Field isTitle label="Tytuł" placeholder="Tytuł" value={draft.title} onChange={(title) => change({ title })} maxLength={300} returnKeyType="done" />
      <Field label="Autor" placeholder="Autor" value={draft.author} onChange={(author) => change({ author })} maxLength={200} returnKeyType="done" />
      <ChipLine label="Status" first={STATES.findIndex(([value]) => value === status)}>
        {STATES.map(([value, label]) => (
          <Chip key={value} role="radio" isWhite label={label} isOn={value === status} onPress={() => change({ status: value, ...(value === "read" && draft.finishedOn === null && edit?.status !== "read" && { finishedOn: data.today }) })} />
        ))}
      </ChipLine>
      <View style={styles.pair}>
        <View style={styles.grow}>
          <BigField label="Liczba stron" placeholder="320" value={draft.pages} onChange={(pages) => change({ pages })} inputMode="numeric" maxLength={6} />
        </View>
        {status === "now" && (
          <View style={styles.grow}>
            <BigField label="Jestem na stronie" placeholder="0" value={draft.page} isWrong={read.badPage} onChange={(page) => change({ page })} inputMode="numeric" maxLength={6} />
          </View>
        )}
      </View>
      <ChipLine label="Gatunek" first={data.genres.findIndex(({ id }) => id === genreId) + 1}>
        <GenreChip name={NO_GENRE.name} color={NO_GENRE.color} isOn={genreId === null} onPress={() => change({ genreId: null })} />
        {data.genres.map(({ id, name, color }) => (
          <GenreChip key={id} name={name} color={color} isOn={id === genreId} onPress={() => change({ genreId: id })} />
        ))}
        <Press accessibilityLabel="Nowy gatunek" onPress={onNewGenre} style={styles.newGenre}>
          <Txt color={colors.link} style={styles.newGenreText}>
            Nowy
          </Txt>
        </Press>
      </ChipLine>
      {status === "read" && (
        <>
          <Card style={styles.rating}>
            <Rating size={32} value={draft.rating} onChange={(rating) => change({ rating })} />
          </Card>
          <FinishedOn data={data} day={draft.finishedOn} onChange={(finishedOn) => change({ finishedOn })} />
          <TextArea label="Notatka" placeholder="Co z niej zostanie na dłużej?" rows={3} maxLength={NOTE_LENGTH} value={draft.note} onChange={(note) => change({ note })} />
        </>
      )}
      {edit && <DeleteButton label="Usuń książkę" onPress={() => void actions.removeBook(edit, onRemoved)} />}
    </Form>
  );
}

export const GenreChip = ({ name, color, isOn, isGray, onPress }: { name: string; color: string; isOn: boolean; isGray?: boolean; onPress: () => void }) => <Chip role="radio" isWhite={!isGray} label={name} dot={color} isOn={isOn} onPress={onPress} />;

const Rating = ({ value, size, onChange }: { value: number; size: number; onChange: (value: number) => void }) => (
  <Stars
    value={value}
    size={size}
    onChange={onChange}
    note={(shown) => (
      <Txt variant="secondary" color={colors.secondary}>
        {shown ? `${shown} z 5, ${RATINGS[shown]}` : RATINGS[0]}
      </Txt>
    )}
  />
);

function FinishedOn({ data, day, onChange }: { data: LearnData; day: string | null; onChange: (day: string) => void }) {
  const { open, toggle } = useFold();
  return (
    <CardList>
      <Expandable label="Skończona" value={day ? capital(dayName(day, data.today)) : "Bez daty"} isOpen={open !== null} onToggle={toggle("day")}>
        <MonthPicker value={day} today={data.today} weekStart={data.weekStart} from={FIRST_DAY} to={data.today} onChange={onChange} />
      </Expandable>
    </CardList>
  );
}

type FinishProps = Props<FinishDraft>;
export const finishParts = (props: FinishProps & { data: LearnData }): SheetParts => ({ title: "Skończona!", subtitle: props.draft.book.title, isTall: "fit", body: <FinishForm {...props} /> });
function FinishForm({ draft, data, change, close }: FinishProps & { data: LearnData }) {
  const { actions } = useLearn();
  return (
    <Form problem="" label="Zapisz jako przeczytaną" onSave={() => void actions.finishBook(draft, close)}>
      <Card style={styles.finish}>
        <Rating size={38} value={draft.rating} onChange={(rating) => change({ rating })} />
      </Card>
      <FinishedOn data={data} day={draft.finishedOn} onChange={(finishedOn) => change({ finishedOn })} />
      <TextArea label="Notatka" placeholder="Co z niej zostanie na dłużej?" rows={3} maxLength={NOTE_LENGTH} value={draft.note} onChange={(note) => change({ note })} />
      <Txt variant="secondary" color={colors.secondary} style={styles.center}>
        {challengeText(data, draft.book, draft.finishedOn)}
      </Txt>
    </Form>
  );
}

const JUMPS = [-10, 10, 25, 50];
type PageProps = Props<PageDraft> & { onFinish: () => void };
export const pageParts = (props: PageProps): SheetParts => ({ title: "Na której stronie?", subtitle: props.draft.book.title, isTall: "fit", body: <PageForm {...props} /> });
function PageForm({ draft, change, close, onFinish }: PageProps) {
  const { actions } = useLearn();
  const { book, text } = draft;
  const { problem, input, part, isLast, note } = readPage(draft);
  return (
    <>
      <View style={styles.page}>
        <View accessible accessibilityLabel={`Strona ${input} z ${book.pages}, ${note}`} accessibilityLiveRegion="polite" style={styles.number}>
          <Txt style={styles.big}>{text || "0"}</Txt>
          <Caret />
          <Txt color={colors.secondary} style={styles.of}>{`z ${book.pages}`}</Txt>
        </View>
        <Bar part={part} color={BOOKS} style={styles.bar} />
        <Txt color={colors.secondary} style={styles.note}>
          {note}
        </Txt>
        <View style={styles.jumps}>
          {JUMPS.map((by) => (
            <View key={by} style={styles.grow}>
              <Chip label={`${by < 0 ? "−" : "+"}${Math.abs(by)}`} accessibilityLabel={`${by < 0 ? "Cofnij o" : "Dodaj"} ${Math.abs(by)} stron`} onPress={() => change(movePage(draft, by))} />
            </View>
          ))}
        </View>
      </View>
      <View style={styles.pad}>
        <Keypad comma="" onKey={(key) => change(typePage(draft, key))} />
        <View style={styles.save}>
          <Button label={problem || (isLast ? "Skończona, oceń" : "Zapisz stronę")} disabled={problem !== ""} onPress={() => (isLast ? onFinish() : void actions.setPage(book, input, close))} />
        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  center: { textAlign: "center" },
  pair: { flexDirection: "row", gap: 10 },
  newGenre: { minHeight: 44, borderRadius: 22, paddingHorizontal: 16, justifyContent: "center", backgroundColor: colors.card },
  newGenreText: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 20 },
  rating: { paddingTop: 10, paddingHorizontal: 8, paddingBottom: 14 },
  finish: { paddingTop: 14, paddingHorizontal: 8, paddingBottom: 18 },
  page: { paddingHorizontal: 16, paddingBottom: 14, gap: 10 },
  number: { height: 68, flexDirection: "row", alignItems: "baseline", justifyContent: "center", gap: 4 },
  big: { fontFamily: fonts.bold, fontSize: 52, lineHeight: 68, letterSpacing: -1.82, fontVariant: ["tabular-nums"] },
  of: { fontFamily: fonts.semibold, fontSize: 24, lineHeight: 30, letterSpacing: -0.48 },
  bar: { height: 8, borderRadius: 4 },
  note: { textAlign: "center", fontSize: 15, lineHeight: 20 },
  jumps: { flexDirection: "row", gap: 8 },
  pad: { paddingHorizontal: 10, paddingBottom: 18, backgroundColor: "#e6e6e7" },
  save: { paddingHorizontal: 6 },
});
