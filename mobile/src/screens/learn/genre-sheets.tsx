import Plus from "lucide-react-native/icons/plus";
import { ScrollView, StyleSheet, View } from "react-native";

import { Button } from "~/components/button";
import { Card, CardList, Dot } from "~/components/card";
import { ChipLine } from "~/components/choices";
import { Field } from "~/components/field";
import { Press } from "~/components/press";
import { RemoveMark } from "~/components/remove-mark";
import type { SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { colors } from "~/theme";

import { GenreChip } from "./book-sheets";
import { genreColors, type GenreDraft, readGenre } from "./form-model";
import { Cover, Form, Go } from "./look";
import { bookText, booksText, NO_GENRE } from "./model";
import { useLearn } from "./provider";

export const genresParts = (): SheetParts => ({ title: "Gatunki", subtitle: "Książki z usuniętego gatunku zostają bez gatunku.", body: <Genres /> });
function Genres() {
  const { data, actions, openGenre } = useLearn();
  return (
    <>
      {data.genres.length > 0 && (
        <CardList inset={50}>
          {data.genres.map((genre) => {
            const count = data.books.filter(({ genreId }) => genreId === genre.id).length;
            return (
              <View key={genre.id} style={styles.row}>
                <Press accessibilityLabel={`Usuń gatunek: ${genre.name}`} onPress={() => void actions.removeGenre(genre)} style={styles.remove}>
                  <RemoveMark />
                </Press>
                <Press accessibilityLabel={`Zmień gatunek: ${genre.name}`} onPress={() => openGenre(genre)} containerStyle={styles.grow} style={styles.genre}>
                  <Dot color={genre.color} />
                  <Txt style={styles.grow}>{genre.name}</Txt>
                  {count > 0 && (
                    <Txt variant="secondary" color={colors.secondary}>
                      {booksText(count)}
                    </Txt>
                  )}
                  <Go />
                </Press>
              </View>
            );
          })}
        </CardList>
      )}
      <Button kind="quiet" Icon={Plus} label="Nowy gatunek" onPress={() => openGenre(null)} />
    </>
  );
}

type GenreProps = { draft: GenreDraft; change: (next: Partial<GenreDraft>) => void; close: () => void; onSaved: (id: string) => void };
export const genreParts = (props: GenreProps): SheetParts => ({ title: props.draft.edit ? "Zmień gatunek" : "Nowy gatunek", isTall: "fit", body: <GenreForm {...props} /> });
function GenreForm({ draft, change, onSaved }: GenreProps) {
  const { data, actions } = useLearn();
  const { problem, input } = readGenre(draft, data);
  return (
    <Form problem={problem} label={draft.edit ? "Zapisz zmiany" : "Dodaj gatunek"} onSave={() => void actions.saveGenre(input, onSaved)}>
      <Field isTitle label="Nazwa gatunku" placeholder="Nazwa, np. Reportaż" value={draft.name} onChange={(name) => change({ name })} maxLength={40} returnKeyType="done" />
      <Card accessibilityRole="radiogroup" accessibilityLabel="Kolor" style={styles.colors}>
        {genreColors(data, draft.edit).map(({ value, label, isUsed }) => {
          const isOn = value === draft.color;
          return (
            <Press key={value} accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked: isOn }} onPress={() => change({ color: value })} containerStyle={styles.cell} style={styles.swatch}>
              <View style={[styles.ring, isOn && styles.ringOn]}>
                <View style={[styles.color, { backgroundColor: value }, isUsed && !isOn && styles.used]} />
              </View>
            </Press>
          );
        })}
      </Card>
    </Form>
  );
}

// `ids`: the books that had none when this was opened; they stay on the list after a choice
type FillProps = { ids: string[]; picked: Record<string, string>; onPick: (bookId: string, genreId: string | null) => void; close: () => void };
export const fillParts = (props: FillProps): SheetParts => ({ title: "Uzupełnij gatunki", subtitle: "Wybór zapisuje się od razu.", isTall: "fit", body: <Fill {...props} /> });
function Fill({ ids, picked, onPick, close }: FillProps) {
  const { data, actions } = useLearn();
  const books = ids.flatMap((id) => data.books.find((book) => book.id === id) ?? []);
  return (
    <>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        {books.map((book) => {
          const chosen = picked[book.id] ?? book.genreId;
          return (
            <Card key={book.id} style={styles.fill}>
              <View style={styles.book}>
                <Cover book={book} size="tiny" />
                <View style={styles.grow}>
                  <Txt variant="bodyStrong">{book.title}</Txt>
                  <Txt variant="secondary" color={colors.secondary}>
                    {bookText(book).author}
                  </Txt>
                </View>
              </View>
              <ChipLine label={`Gatunek: ${book.title}`}>
                {data.genres.map(({ id, name, color }) => (
                  <GenreChip
                    key={id}
                    isGray
                    name={name}
                    color={color}
                    isOn={id === chosen}
                    onPress={() => {
                      if (id === chosen) return;
                      onPick(book.id, id);
                      void actions.setGenre(book, id).then((isSaved) => isSaved || onPick(book.id, null));
                    }}
                  />
                ))}
              </ChipLine>
            </Card>
          );
        })}
        {data.genres.length === 0 && <Txt color={colors.secondary}>{`Nie masz jeszcze gatunków. Książki zostają w „${NO_GENRE.name}”.`}</Txt>}
      </ScrollView>
      <View style={styles.foot}>
        <Button label="Gotowe" onPress={close} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  row: { flexDirection: "row", alignItems: "center" },
  remove: { width: 50, height: 54, alignItems: "center", justifyContent: "center" },
  genre: { minHeight: 54, flexDirection: "row", alignItems: "center", gap: 10, paddingRight: 14 },
  colors: { flexDirection: "row", flexWrap: "wrap", rowGap: 4, paddingVertical: 10, paddingHorizontal: 8 },
  cell: { width: `${100 / 6}%`, alignItems: "center" },
  swatch: { width: 48, height: 48, alignItems: "center", justifyContent: "center" },
  ring: { width: 44, height: 44, borderRadius: 22, borderWidth: 2.5, borderColor: "transparent", alignItems: "center", justifyContent: "center" },
  ringOn: { borderColor: colors.text },
  color: { width: 34, height: 34, borderRadius: 17 },
  used: { opacity: 0.32 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  body: { paddingHorizontal: 16, paddingBottom: 12, gap: 14 },
  fill: { paddingTop: 14, paddingHorizontal: 16, paddingBottom: 16, overflow: "hidden" },
  book: { flexDirection: "row", alignItems: "center", gap: 12, paddingBottom: 12 },
  foot: { paddingTop: 4, paddingHorizontal: 16, paddingBottom: 18 },
});
