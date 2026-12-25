import ArrowUpDown from "lucide-react-native/icons/arrow-up-down";
import Plus from "lucide-react-native/icons/plus";
import { useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import type { Book, BookStatus } from "@/features/learn/model";

import { Chip, ChipLine } from "~/components/choices";
import { Press } from "~/components/press";
import { SearchField } from "~/components/search-field";
import { Txt } from "~/components/text";
import { colors, fonts } from "~/theme";

import { Bar, BOOKS, Cover, Empty } from "./look";
import { BOOK_FILTERS, booksOf, bookText, libraryText, SORTS } from "./model";
import { LearnPage } from "./page";
import { useLearn } from "./provider";

export function BooksScreen() {
  const { data, sort, openBook, openSort } = useLearn();
  const router = useRouter();
  const [filter, setFilter] = useState<BookStatus | "all">("all");
  const [text, setText] = useState("");
  const books = booksOf(data, filter, text, sort);
  const sortName = SORTS.find(([value]) => value === sort)![1];
  return (
    <LearnPage title="Książki" lead={libraryText(data)} add={{ Icon: Plus, label: "Dodaj książkę", onPress: () => openBook(null) }}>
      <SearchField label="Szukaj książki" placeholder="Tytuł albo autor" value={text} onChange={setText} />
      <View style={styles.filters}>
        <ChipLine label="Status">
          {BOOK_FILTERS.map(([value, label]) => (
            <Chip key={value} role="radio" isWhite label={`${label} ${value === "all" ? data.books.length : data.books.filter(({ status }) => status === value).length}`} isOn={value === filter} onPress={() => setFilter(value)} />
          ))}
        </ChipLine>
      </View>
      <Press accessibilityLabel={`Sortowanie: ${sortName}`} onPress={openSort} containerStyle={styles.sortPlace} style={styles.sort}>
        <ArrowUpDown size={16} color={colors.link} strokeWidth={2.25} />
        <Txt color={colors.link} style={styles.sortText}>
          {sortName}
        </Txt>
      </Press>
      {books.length > 0 ? (
        <View style={styles.books}>
          {books.map((book) => (
            <BookTile key={book.id} book={book} onOpen={() => router.push({ pathname: "/moduly/nauka/ksiazka/[id]", params: { id: book.id, from: "books" } })} />
          ))}
        </View>
      ) : (
        <Empty>{text.trim() ? `Nie ma książki „${text.trim()}”.` : "Nic tu jeszcze nie ma."}</Empty>
      )}
    </LearnPage>
  );
}

function BookTile({ book, onOpen }: { book: Book; onOpen: () => void }) {
  const { about, part, percent, row } = bookText(book);
  return (
    <Press accessibilityLabel={about} onPress={onOpen} containerStyle={styles.book}>
      <Cover book={book} size="shelf" />
      <View style={styles.under}>
        {book.status === "now" && <Bar part={part} color={BOOKS} style={styles.grow} />}
        <Txt variant="secondary" color={colors.secondary}>
          {book.status === "now" ? percent : row}
        </Txt>
      </View>
    </Press>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  filters: { paddingTop: 10, paddingBottom: 12 },
  sortPlace: { alignSelf: "flex-start", marginVertical: -8 },
  sort: { height: 44, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 4 },
  sortText: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 20 },
  // Three in a row, with 12 between them
  books: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -6, rowGap: 18, paddingTop: 14 },
  book: { width: `${100 / 3}%`, paddingHorizontal: 6 },
  under: { height: 26, flexDirection: "row", alignItems: "center", gap: 8 },
});
