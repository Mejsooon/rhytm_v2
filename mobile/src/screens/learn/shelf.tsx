import { StyleSheet, View } from "react-native";

import { colors } from "~/theme";

import { EMPTY_HEIGHT } from "./model";

type Props = { books: ({ color: string; height: number } | null)[]; picked: number | null; height: number; isPlain?: boolean };

// Books read this year and the places that still wait. `isPlain`: only to look at.
export const Shelf = ({ books, picked, height, isPlain }: Props) => (
  <View style={[styles.shelf, { height }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
    {books.map((book, i) => (
      <View
        key={i}
        style={[
          styles.book,
          { height: Math.round((height - 3) * (book?.height ?? EMPTY_HEIGHT)) },
          book ? { backgroundColor: book.color } : isPlain ? styles.empty : [styles.waiting, picked === i && styles.chosen],
          book !== null && picked !== null && picked !== i && styles.faded,
        ]}
      />
    ))}
  </View>
);

const styles = StyleSheet.create({
  shelf: { flexDirection: "row", alignItems: "flex-end", gap: 3, borderBottomWidth: 3, borderBottomColor: "#dcd8d0" },
  book: { flex: 1, minWidth: 2, maxWidth: 34, borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  empty: { backgroundColor: "#ececeb" },
  waiting: { borderWidth: 1.5, borderStyle: "dashed", borderColor: "#c4c4c8" },
  chosen: { borderColor: colors.text },
  faded: { opacity: 0.4 },
});
