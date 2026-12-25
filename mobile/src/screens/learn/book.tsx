import Bookmark from "lucide-react-native/icons/bookmark";
import CircleSlash from "lucide-react-native/icons/circle-slash";
import { useLocalSearchParams } from "expo-router";
import { StyleSheet, View } from "react-native";

import type { Book } from "@/features/learn/model";

import { Button } from "~/components/button";
import { Card, CardList, Dot } from "~/components/card";
import { Press } from "~/components/press";
import { SectionHead } from "~/components/section-head";
import { Txt } from "~/components/text";
import { colors, fonts } from "~/theme";

import { Bar, BigCount, BOOKS, Cover, Empty, Stars } from "./look";
import { BOOK_STATES, bookText, dateText, genreOf, NO_GENRE, RATINGS } from "./model";
import { LearnPage } from "./page";
import { useLearn } from "./provider";

export function BookScreen() {
  const { data, actions, openBook } = useLearn();
  const { id } = useLocalSearchParams<{ id: string }>();
  const book = data.books.find((one) => one.id === id);
  if (!book)
    return (
      <LearnPage title="Książka">
        <Empty>Tej książki już nie ma.</Empty>
      </LearnPage>
    );
  const { status } = book;
  const { author, pages } = bookText(book);
  const genre = genreOf(data, book) ?? NO_GENRE;
  return (
    <LearnPage title={book.title} lead={author} onEdit={() => openBook(book)}>
      <View style={styles.head}>
        <Cover book={book} size="page" />
        <View style={styles.about}>
          <Txt style={styles.state}>{BOOK_STATES[status]}</Txt>
          <Txt color={colors.secondary} style={styles.fact}>
            {pages}
          </Txt>
          <View style={styles.genre}>
            <Dot color={genre.color} />
            <Txt color={colors.secondary} style={styles.fact}>
              {genre.name}
            </Txt>
          </View>
        </View>
      </View>
      {status === "now" && <Reading book={book} />}
      {status === "read" && <Finished book={book} />}
      {(status === "want" || status === "drop") && <Button label={status === "want" ? "Zacznij czytać" : "Wróć do czytania"} onPress={() => void actions.moveBook(book, "now")} />}
    </LearnPage>
  );
}

function Reading({ book }: { book: Book }) {
  const { actions, openPage, openFinish } = useLearn();
  const { page, ofPages, percent, part, left } = bookText(book);
  return (
    <>
      <Card style={styles.card}>
        <BigCount value={page} unit={ofPages} percent={percent} />
        <Bar part={part} color={BOOKS} isLarge style={styles.bar} />
        <Txt color={colors.secondary} style={styles.fact}>
          {left}
        </Txt>
        <View style={styles.buttons}>
          <View style={styles.grow}>
            <Button label="Zmień stronę" onPress={() => openPage(book)} />
          </View>
          <View style={styles.grow}>
            <Button kind="quiet" label="Skończona" onPress={() => openFinish(book)} />
          </View>
        </View>
      </Card>
      <View style={styles.actions}>
        <CardList inset={52}>
          <ActionRow Icon={Bookmark} label="Odłóż na później" onPress={() => void actions.moveBook(book, "want")} />
          <ActionRow Icon={CircleSlash} label="Porzuć" onPress={() => void actions.moveBook(book, "drop")} />
        </CardList>
      </View>
    </>
  );
}

const ActionRow = ({ Icon, label, onPress }: { Icon: typeof Bookmark; label: string; onPress: () => void }) => (
  <Press onPress={onPress} style={styles.action}>
    <Icon size={20} color={colors.text} />
    <Txt>{label}</Txt>
  </Press>
);

function Finished({ book }: { book: Book }) {
  const { data, actions } = useLearn();
  return (
    <>
      <Card style={styles.rating}>
        <Stars value={book.rating} size={32} onChange={(rating) => actions.rateBook(book, rating)} note={(shown) => <Txt style={styles.rated}>{shown ? RATINGS[shown] : "bez oceny"}</Txt>} />
        {book.finishedOn && <Txt variant="secondary" color={colors.secondary}>{`Skończona ${dateText(book.finishedOn, data.today)}`}</Txt>}
      </Card>
      {book.note !== "" && (
        <>
          <SectionHead title="Notatka" />
          <Card style={styles.note}>
            <Txt selectable>{book.note}</Txt>
          </Card>
        </>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  head: { flexDirection: "row", alignItems: "center", gap: 16, paddingTop: 4, paddingHorizontal: 4, paddingBottom: 18 },
  about: { flex: 1, minWidth: 0, gap: 6 },
  state: { fontFamily: fonts.semibold, fontSize: 19, lineHeight: 24 },
  fact: { fontSize: 15, lineHeight: 20 },
  genre: { flexDirection: "row", alignItems: "center", gap: 7 },
  card: { paddingTop: 18, paddingHorizontal: 16, paddingBottom: 16, borderRadius: 28 },
  bar: { marginVertical: 10 },
  buttons: { flexDirection: "row", gap: 8, paddingTop: 16 },
  actions: { marginTop: 12 },
  action: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 16 },
  rating: { alignItems: "center", paddingTop: 16, paddingHorizontal: 8, paddingBottom: 18, borderRadius: 28 },
  rated: { fontFamily: fonts.semibold, paddingTop: 2 },
  note: { paddingVertical: 14, paddingHorizontal: 16 },
});
