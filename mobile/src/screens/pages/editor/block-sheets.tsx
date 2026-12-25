import Code from "lucide-react-native/icons/code";
import FileText from "lucide-react-native/icons/file-text";
import Heading1 from "lucide-react-native/icons/heading-1";
import Heading2 from "lucide-react-native/icons/heading-2";
import Heading3 from "lucide-react-native/icons/heading-3";
import ImageIcon from "lucide-react-native/icons/image";
import Lightbulb from "lucide-react-native/icons/lightbulb";
import Link from "lucide-react-native/icons/link";
import List from "lucide-react-native/icons/list";
import ListCollapse from "lucide-react-native/icons/list-collapse";
import ListOrdered from "lucide-react-native/icons/list-ordered";
import Minus from "lucide-react-native/icons/minus";
import SquareCheckBig from "lucide-react-native/icons/square-check-big";
import Table2 from "lucide-react-native/icons/table-2";
import TextQuote from "lucide-react-native/icons/text-quote";
import Type from "lucide-react-native/icons/type";
import type { LucideIcon } from "lucide-react-native";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { blockName, isTextBlock, itemOf, TEXT_ITEMS } from "@/features/pages/editor/menu";
import { isLink, linkHref } from "@/features/pages/page-model";
import type { EditorBlock, EditorCommand } from "@/features/phone/editor-scene";

import { Card, CardList } from "~/components/card";
import { Chip, ChipLine } from "~/components/choices";
import { Field } from "~/components/field";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { Form } from "~/screens/learn/look";
import { colors, fonts } from "~/theme";

import { ActionRow, GroupTitle } from "../look";
import { type PagesSheet, usePages } from "../provider";
import { Swatches } from "./format-bar";

type Give = (command: EditorCommand) => void;
const ICONS: Record<string, LucideIcon> = {
  paragraph: Type,
  h1: Heading1,
  h2: Heading2,
  h3: Heading3,
  bulletListItem: List,
  numberedListItem: ListOrdered,
  checkListItem: SquareCheckBig,
  toggleListItem: ListCollapse,
  callout: Lightbulb,
  quote: TextQuote,
  codeBlock: Code,
};
const OTHERS = [
  { id: "page", name: "Podstrona", Icon: FileText },
  { id: "divider", name: "Separator", Icon: Minus },
  { id: "image", name: "Zdjęcie", Icon: ImageIcon },
  { id: "bookmark", name: "Link z podglądem", Icon: Link },
];

export const addBlockSheet = (onPick: (item: string) => void): PagesSheet => ({ title: "Dodaj blok", body: <AddBlock onPick={onPick} /> });

function AddBlock({ onPick }: { onPick: (item: string) => void }) {
  return (
    <>
      <Tile Icon={Table2} label="Baza danych" onPress={() => onPick("database")} />
      <GroupTitle>Tekst</GroupTitle>
      <View style={styles.tiles}>
        {TEXT_ITEMS.map(({ id, name }) => (
          <Tile key={id} isHalf Icon={ICONS[id]} label={name} onPress={() => onPick(id)} />
        ))}
      </View>
      <GroupTitle>Media i układ</GroupTitle>
      <View style={styles.tiles}>
        {OTHERS.map(({ id, name, Icon }) => (
          <Tile key={id} isHalf Icon={Icon} label={name} onPress={() => onPick(id)} />
        ))}
      </View>
    </>
  );
}

const Tile = ({ Icon, label, isHalf, onPress }: { Icon: LucideIcon; label: string; isHalf?: boolean; onPress: () => void }) => (
  <Card style={isHalf && styles.half}>
    <Press onPress={onPress} style={styles.tile}>
      <Icon size={18} color={colors.secondary} />
      <Txt style={styles.name}>{label}</Txt>
    </Press>
  </Card>
);

type Options = { block: EditorBlock; give: Give; onCopyLink: () => void };
export const blockSheet = (options: Options): PagesSheet => ({ title: blockName(options.block.type, options.block.props), body: <BlockOptions {...options} /> });

function BlockOptions({ block: { id, type, props, canGoUp, canGoDown }, give, onCopyLink }: Options) {
  const { close } = usePages();
  const [item, setItem] = useState(itemOf(type, props));
  const [look, setLook] = useState({ textColor: String(props.textColor ?? "default"), backgroundColor: String(props.backgroundColor ?? "default") });
  const then = (command: EditorCommand) => () => {
    close();
    give(command);
  };
  return (
    <>
      {isTextBlock(type) && (
        <>
          <GroupTitle>Zamień na</GroupTitle>
          <ChipLine label="Zamień na" first={TEXT_ITEMS.findIndex((one) => one.id === item)}>
            {TEXT_ITEMS.map((one) => (
              <Chip
                key={one.id}
                isWhite
                role="radio"
                label={one.name}
                isOn={one.id === item}
                onPress={() => {
                  setItem(one.id);
                  give({ do: "turn", ids: [id], item: one.id });
                }}
              />
            ))}
          </ChipLine>
          {(["textColor", "backgroundColor"] as const).map((name) => (
            <View key={name} style={styles.colors}>
              <GroupTitle>{name === "textColor" ? "Kolor tekstu" : "Tło"}</GroupTitle>
              <Swatches
                name={name}
                value={look[name]}
                onPick={(color) => {
                  setLook({ ...look, [name]: color });
                  give({ do: "colorBlocks", ids: [id], name, color });
                }}
              />
            </View>
          ))}
        </>
      )}
      <CardList>
        {canGoUp && <ActionRow key="up" label="Przenieś wyżej" onPress={then({ do: "move", id, by: -1 })} />}
        {canGoDown && <ActionRow key="down" label="Przenieś niżej" onPress={then({ do: "move", id, by: 1 })} />}
        <ActionRow key="copy" label="Duplikuj" onPress={then({ do: "duplicate", ids: [id] })} />
        <ActionRow key="pick" label="Zaznacz kilka bloków" onPress={then({ do: "pick", ids: [id] })} />
        <ActionRow
          key="link"
          label="Kopiuj link do bloku"
          onPress={() => {
            close();
            onCopyLink();
          }}
        />
        <ActionRow key="remove" isDanger label="Usuń" onPress={then({ do: "remove", ids: [id] })} />
      </CardList>
    </>
  );
}

// `isBlock`: a block with the link on its own, not a part of the text
export const linkSheet = (isBlock: boolean, onSave: (address: string) => void): PagesSheet => ({ title: isBlock ? "Link z podglądem" : "Link", isTall: "fit", body: <LinkForm isBlock={isBlock} onSave={onSave} /> });

function LinkForm({ isBlock, onSave }: { isBlock: boolean; onSave: (address: string) => void }) {
  const { close } = usePages();
  const [text, setText] = useState("");
  const href = linkHref(text.trim());
  return (
    <Form
      problem={href && isLink(text.trim()) ? "" : "Wpisz adres"}
      label={isBlock ? "Dodaj link" : "Wstaw link"}
      onSave={() => {
        close();
        onSave(href!);
      }}
    >
      <Field label="Adres" placeholder="np. ikea.com/pl" autoFocus maxLength={2000} keyboardType="url" autoCapitalize="none" value={text} onChange={setText} />
    </Form>
  );
}

const styles = StyleSheet.create({
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  half: { width: "48.8%" },
  tile: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 4, paddingHorizontal: 14 },
  name: { flex: 1, minWidth: 0, fontFamily: fonts.medium, fontSize: 16, lineHeight: 22 },
  colors: { gap: 14 },
});
