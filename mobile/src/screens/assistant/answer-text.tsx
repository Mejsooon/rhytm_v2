// The text of an answer. The markers of the sources stay out: they are in the sheet under the answer.
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";

import { type AnswerBlock, answerBlocks, type AnswerPart } from "@/features/assistant/answer-parts";

import { Card } from "~/components/card";
import { Txt } from "~/components/text";
import { colors, fonts, GUTTER } from "~/theme";

const Parts = ({ parts }: { parts: AnswerPart[] }) => parts.map((part, i) => (typeof part === "string" ? part : "bold" in part ? <Text key={i} style={styles.strong}>{part.bold}</Text> : null));

// Of a column with sentences
const WORDS = 170;
// The widths of the web are for smaller letters
const LARGER = 1.12;

function Table({ head, rows, widths }: Extract<AnswerBlock, { type: "table" }>) {
  const room = useWindowDimensions().width - 2 * GUTTER;
  const asked = widths.map((width) => (width === null ? WORDS : Math.round(width * LARGER)));
  const over = room - asked.reduce((sum, width) => sum + width, 0);
  // What is left goes to the sentences, or to the names in the first column
  const wide = Math.max(0, widths.indexOf(null));
  const sizes = asked.map((width, i) => (i === wide && over > 0 ? width + over : width));
  const cell = (i: number) => [styles.cell, { width: sizes[i] }, i > 0 && widths[i] !== null && styles.right];
  return (
    <Card style={styles.table}>
      <ScrollView horizontal scrollEnabled={over < 0} showsHorizontalScrollIndicator={over < 0}>
        <View>
          <View style={styles.row}>
            {head.map((parts, i) => (
              <Txt key={i} color={colors.secondary} style={[cell(i), styles.header]}>
                <Parts parts={parts} />
              </Txt>
            ))}
          </View>
          {rows.map((row, j) => (
            <View key={j} accessible style={[styles.row, styles.line]}>
              {row.map((parts, i) => (
                <Txt key={i} style={cell(i)}>
                  <Parts parts={parts} />
                </Txt>
              ))}
            </View>
          ))}
        </View>
      </ScrollView>
    </Card>
  );
}

// `isOpen`: more of it is still being written
export const AnswerText = ({ text, isOpen = false }: { text: string; isOpen?: boolean }) =>
  answerBlocks(text, {}, isOpen).map((block, i) => {
    if (block.type === "table") return <Table key={i} {...block} />;
    if (block.type === "text") {
      return (
        <Txt key={i} selectable style={styles.text}>
          <Parts parts={block.parts} />
        </Txt>
      );
    }
    return (
      <View key={i} style={styles.list}>
        {block.items.map((parts, j) => (
          <View key={j} accessible style={styles.item}>
            <Txt color={colors.secondary} style={[styles.text, styles.mark]}>
              {block.start === null ? "•" : `${block.start + j}.`}
            </Txt>
            <Txt selectable style={[styles.text, styles.words]}>
              <Parts parts={parts} />
            </Txt>
          </View>
        ))}
      </View>
    );
  });

const styles = StyleSheet.create({
  text: { fontSize: 17, lineHeight: 25, paddingHorizontal: 4 },
  strong: { fontFamily: fonts.semibold },
  list: { gap: 4 },
  item: { flexDirection: "row" },
  mark: { minWidth: 24, paddingRight: 0, fontVariant: ["tabular-nums"] },
  words: { flex: 1 },
  table: { overflow: "hidden" },
  row: { flexDirection: "row" },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  cell: { fontSize: 15, lineHeight: 20, paddingVertical: 11, paddingHorizontal: 16, fontVariant: ["tabular-nums"] },
  header: { fontFamily: fonts.medium, fontSize: 13, paddingTop: 10, paddingBottom: 8 },
  right: { textAlign: "right" },
});
