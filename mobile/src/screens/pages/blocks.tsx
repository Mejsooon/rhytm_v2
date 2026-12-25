import Check from "lucide-react-native/icons/check";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import Link from "lucide-react-native/icons/link";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Image, StyleSheet, Text, View } from "react-native";

import { type DocBlock, IMG } from "@/features/pages/doc-model";
import { linkDomain } from "@/features/pages/page-model";

import { Card } from "~/components/card";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { colors, fonts } from "~/theme";

import { backgroundColor, numbersOf, type Run, runsOf, textColor } from "./blocks-model";
import { DatabaseBlock } from "./database";
import { Go } from "./look";
import { IconTile, PageIcon } from "./page-icon";
import { useContent, useOpenLink } from "./provider";

type OnCheck = (blockId: string, isChecked: boolean) => void;
const textOf = (block: DocBlock) => runsOf(block.content).map(({ text }) => text).join("");

export function Blocks({ blocks, onCheck, isInner }: { blocks: DocBlock[]; onCheck: OnCheck; isInner?: boolean }) {
  const numbers = numbersOf(blocks);
  return (
    <View style={isInner && styles.inner}>
      {blocks.map((block, i) => (
        <Block key={block.id} block={block} number={numbers[i]} onCheck={onCheck} />
      ))}
    </View>
  );
}

function Block({ block, number, onCheck }: { block: DocBlock; number: number | null; onCheck: OnCheck }) {
  const [isOpen, setOpen] = useState(false);
  const isToggle = block.type === "toggleListItem" || (block.type === "heading" && block.props?.isToggleable === true);
  return (
    <View>
      <Body block={block} number={number} onCheck={onCheck} fold={isToggle ? { isOpen, onPress: () => setOpen(!isOpen) } : null} />
      {!!block.children?.length && (!isToggle || isOpen) && <Blocks isInner blocks={block.children} onCheck={onCheck} />}
    </View>
  );
}

type Fold = { isOpen: boolean; onPress: () => void };
const HEADINGS = { 1: "h1", 2: "h2", 3: "h3" } as const;

function Body({ block, number, onCheck, fold }: { block: DocBlock; number: number | null; onCheck: OnCheck; fold: Fold | null }) {
  const { type, props = {} } = block;
  const { files, edit } = useContent();
  const runs = runsOf(block.content);
  const color = textColor(props.textColor);
  const background = backgroundColor(props.backgroundColor);
  const box = [styles.block, background !== undefined && { backgroundColor: background }];
  const align = props.textAlignment === "center" || props.textAlignment === "right" ? props.textAlignment : undefined;

  if (type === "checkListItem") {
    const isDone = props.checked === true;
    return (
      <View style={[box, styles.list]}>
        <Press accessibilityRole="checkbox" accessibilityLabel={`${isDone ? "Odznacz" : "Odhacz"}: ${textOf(block)}`} accessibilityState={{ checked: isDone }} onPress={() => onCheck(block.id, !isDone)} style={styles.mark}>
          <View style={[styles.check, isDone && styles.checked]}>{isDone && <Check size={16} color="#ffffff" strokeWidth={3} />}</View>
        </Press>
        <Runs blockId={block.id} runs={runs} color={isDone ? "#6b6b73" : color} style={[styles.listText, isDone && styles.done]} />
      </View>
    );
  }
  if (fold) {
    const heading = type === "heading" ? styles[HEADINGS[props.level as 1 | 2 | 3] ?? "h3"] : null;
    return (
      <View style={[box, styles.list]}>
        <Press accessibilityLabel={`${fold.isOpen ? "Zwiń" : "Rozwiń"}: ${textOf(block)}`} accessibilityState={{ expanded: fold.isOpen }} onPress={fold.onPress} style={styles.mark}>
          <Turn isOpen={fold.isOpen} />
        </Press>
        <Runs blockId={block.id} runs={runs} color={color} style={[styles.listText, heading]} />
      </View>
    );
  }
  switch (type) {
    case "heading":
      return (
        <View style={[box, props.level === 1 || props.level === 2 ? styles.high : styles.low]}>
          <Runs blockId={block.id} isHeading runs={runs} color={color} align={align} style={styles[HEADINGS[props.level as 1 | 2 | 3] ?? "h3"]} />
        </View>
      );
    case "bulletListItem":
      return (
        <View style={[box, styles.item]}>
          <View style={styles.bullet}>
            <View style={[styles.dot, { backgroundColor: color ?? colors.text }]} />
          </View>
          <Runs blockId={block.id} runs={runs} color={color} style={styles.grow} />
        </View>
      );
    case "numberedListItem":
      return (
        <View style={[box, styles.item]}>
          <Txt color={color} style={[styles.text, styles.number]}>{`${number ?? 1}.`}</Txt>
          <Runs blockId={block.id} runs={runs} color={color} style={styles.grow} />
        </View>
      );
    case "quote":
      return (
        <View style={[box, styles.quote]}>
          <Runs blockId={block.id} runs={runs} color={color} />
        </View>
      );
    case "codeBlock":
      return (
        <View style={styles.code}>
          <Txt selectable={!edit} onPress={edit && (() => edit.write(block.id))} style={styles.codeText}>
            {textOf(block)}
          </Txt>
        </View>
      );
    case "callout":
      return (
        <View style={[styles.callout, { backgroundColor: background ?? "#ffffff" }]}>
          <PageIcon icon={typeof props.icon === "string" && props.icon ? props.icon : "emoji:💡"} files={files} size={20} />
          <Runs blockId={block.id} runs={runs} color={color} style={styles.grow} />
        </View>
      );
    case "divider":
      return (
        <View style={styles.divider}>
          <View style={styles.line} />
        </View>
      );
    case "image":
      return <Photo blockId={block.id} url={String(props.url ?? "")} caption={String(props.caption ?? "")} />;
    case "bookmark":
      return props.url ? <Bookmark url={String(props.url)} title={String(props.title ?? "")} /> : null;
    case "page":
      return props.ref ? <Subpage id={String(props.ref)} /> : null;
    case "database":
      return props.ref ? <DatabaseBlock id={String(props.ref)} /> : null;
    default:
      return (
        <View style={box}>
          <Runs blockId={block.id} runs={runs} color={color} align={align} />
        </View>
      );
  }
}

export const Turn = ({ isOpen }: { isOpen: boolean }) => (
  <View style={isOpen && styles.turned}>
    <ChevronRight size={20} color={colors.text} strokeWidth={2.25} />
  </View>
);

function Runs({ blockId, runs, color = colors.text, align, isHeading, style }: { blockId: string; runs: Run[]; color?: string; align?: "center" | "right"; isHeading?: boolean; style?: React.ComponentProps<typeof Txt>["style"] }) {
  const openLink = useOpenLink();
  const { edit } = useContent();
  return (
    <Txt selectable={!edit} onPress={edit && (() => edit.write(blockId))} accessibilityRole={isHeading ? "header" : undefined} color={color} style={[styles.text, style, align && { textAlign: align }]}>
      {runs.map(({ text, styles: marks, href }, i) => (
        <Text
          key={i}
          accessibilityRole={href ? "link" : undefined}
          onPress={href ? () => openLink(href) : undefined}
          style={[
            { color: href ? "#2643a8" : textColor(marks.textColor), backgroundColor: backgroundColor(marks.backgroundColor) ?? (marks.code === true ? "#ececeb" : undefined) },
            marks.bold === true && styles.bold,
            marks.italic === true && (marks.bold === true ? styles.boldItalic : styles.italic),
            marks.code === true && styles.inlineCode,
            (marks.underline === true || marks.strike === true || href !== null) && { textDecorationLine: marks.strike === true ? (marks.underline === true || href ? "underline line-through" : "line-through") : "underline" },
          ]}
        >
          {text}
        </Text>
      ))}
    </Txt>
  );
}

function Photo({ blockId, url, caption }: { blockId: string; url: string; caption: string }) {
  const { files, edit } = useContent();
  const [ratio, setRatio] = useState(1.5);
  if (!url) return null;
  const source = url.startsWith(IMG) ? files[url.slice(IMG.length)] : url;
  return (
    <View style={styles.photo}>
      {source ? (
        <Press accessibilityLabel={`Powiększ zdjęcie${caption && `: ${caption}`}`} onPress={() => edit?.showPhoto(blockId)}>
          <Image source={{ uri: source }} onLoad={({ nativeEvent }) => nativeEvent.source?.height > 0 && setRatio(nativeEvent.source.width / nativeEvent.source.height)} style={{ width: "100%", aspectRatio: ratio }} />
        </Press>
      ) : (
        <Txt color={colors.secondary} style={styles.missing}>
          Nie udało się wczytać zdjęcia.
        </Txt>
      )}
      {caption !== "" && <Txt style={styles.caption}>{caption}</Txt>}
    </View>
  );
}

function Bookmark({ url, title }: { url: string; title: string }) {
  const openLink = useOpenLink();
  return (
    <Press accessibilityRole="link" accessibilityLabel={title || url} onPress={() => openLink(url)} style={styles.card}>
      <View style={styles.linkTile}>
        <Link size={20} color="#2643a8" />
      </View>
      <View style={styles.grow}>
        <Txt style={styles.medium}>{title || linkDomain(url)}</Txt>
        <Txt variant="secondary" color={colors.secondary} numberOfLines={1}>
          {url.replace(/^https?:\/\//i, "")}
        </Txt>
      </View>
    </Press>
  );
}

function Subpage({ id }: { id: string }) {
  const router = useRouter();
  const { files, subpages } = useContent();
  const page = subpages.find((one) => one.id === id);
  if (!page) return null;
  return (
    <Press onPress={() => router.push({ pathname: "/moduly/strony/[page]", params: { page: id } })} style={styles.card}>
      <IconTile icon={page.icon} color={page.color} files={files} />
      <Txt style={[styles.grow, styles.medium]}>{page.title.trim() || "Nowa strona"}</Txt>
      <Go />
    </Press>
  );
}

// Under the last block, the way to write on
export function WriteOn({ children }: { children?: string }) {
  const { edit } = useContent();
  return (
    <Press accessibilityLabel={children ?? "Pisz na końcu strony"} onPress={() => edit?.write(null)} style={styles.writeOn}>
      {children && <Txt color="#8b8b92">{children}</Txt>}
    </Press>
  );
}

export const Missing = ({ children }: { children: string }) => (
  <Card style={styles.missingCard}>
    <Txt color={colors.secondary}>{children}</Txt>
  </Card>
);

const styles = StyleSheet.create({
  inner: { marginLeft: 24 },
  grow: { flex: 1, minWidth: 0 },
  medium: { fontFamily: fonts.medium },
  block: { paddingVertical: 4, paddingHorizontal: 4, borderRadius: 10 },
  text: { fontSize: 17, lineHeight: 25 },
  high: { paddingTop: 18 },
  low: { paddingTop: 12 },
  h1: { fontFamily: fonts.bold, fontSize: 26, lineHeight: 32, letterSpacing: -0.62 },
  h2: { fontFamily: fonts.bold, fontSize: 21, lineHeight: 27, letterSpacing: -0.38 },
  h3: { fontFamily: fonts.semibold, fontSize: 18, lineHeight: 24 },
  bold: { fontFamily: fonts.bold },
  italic: { fontFamily: "Inter_400Regular_Italic" },
  boldItalic: { fontFamily: "Inter_700Bold_Italic" },
  inlineCode: { fontFamily: fonts.mono, fontSize: 15 },
  list: { flexDirection: "row", alignItems: "flex-start", paddingVertical: 0 },
  listText: { flex: 1, minWidth: 0, paddingTop: 10, paddingBottom: 9 },
  mark: { width: 44, height: 44, marginLeft: -10, alignItems: "center", justifyContent: "center" },
  check: { width: 26, height: 26, borderRadius: 8, borderWidth: 1.75, borderColor: colors.outline, alignItems: "center", justifyContent: "center" },
  checked: { backgroundColor: colors.green, borderColor: colors.green },
  done: { textDecorationLine: "line-through", textDecorationColor: "#a5a5ab" },
  turned: { transform: [{ rotate: "90deg" }] },
  item: { flexDirection: "row" },
  bullet: { width: 18, height: 25, marginRight: 8, alignItems: "center", justifyContent: "center" },
  dot: { width: 6, height: 6, borderRadius: 3 },
  number: { width: 26, fontVariant: ["tabular-nums"] },
  quote: { marginVertical: 8, marginLeft: 4, paddingVertical: 2, paddingLeft: 14, borderLeftWidth: 3, borderLeftColor: colors.text, borderRadius: 0 },
  code: { marginVertical: 6, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 14, backgroundColor: "#ececeb" },
  codeText: { fontFamily: fonts.mono, fontSize: 15, lineHeight: 22 },
  callout: { flexDirection: "row", gap: 12, marginVertical: 10, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 18, boxShadow: "0 0 0 0.5px rgba(24,24,27,0.07)" },
  divider: { height: 44, justifyContent: "center", paddingHorizontal: 4 },
  line: { height: 1, backgroundColor: "#d4d4d3" },
  photo: { marginVertical: 8, borderRadius: 20, overflow: "hidden", backgroundColor: "#ffffff", boxShadow: "0 0 0 0.5px rgba(24,24,27,0.08)" },
  caption: { fontSize: 15, lineHeight: 20, paddingVertical: 14, paddingHorizontal: 16 },
  missing: { padding: 16 },
  card: { minHeight: 64, flexDirection: "row", alignItems: "center", gap: 12, marginVertical: 8, paddingVertical: 9, paddingHorizontal: 16, borderRadius: 20, backgroundColor: "#ffffff", boxShadow: "0 0 0 0.5px rgba(24,24,27,0.08)" },
  linkTile: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "#e6ebf7" },
  writeOn: { minHeight: 44, paddingVertical: 9, paddingHorizontal: 4 },
  missingCard: { marginVertical: 8, padding: 16 },
});
