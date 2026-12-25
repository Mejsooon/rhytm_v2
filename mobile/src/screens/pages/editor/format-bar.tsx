import ALargeSmall from "lucide-react-native/icons/a-large-small";
import Bold from "lucide-react-native/icons/bold";
import Check from "lucide-react-native/icons/check";
import Code from "lucide-react-native/icons/code";
import Ellipsis from "lucide-react-native/icons/ellipsis";
import Italic from "lucide-react-native/icons/italic";
import Link from "lucide-react-native/icons/link";
import ListIndentDecrease from "lucide-react-native/icons/list-indent-decrease";
import ListIndentIncrease from "lucide-react-native/icons/list-indent-increase";
import Plus from "lucide-react-native/icons/plus";
import RemoveFormatting from "lucide-react-native/icons/remove-formatting";
import SquareCheckBig from "lucide-react-native/icons/square-check-big";
import Strikethrough from "lucide-react-native/icons/strikethrough";
import Underline from "lucide-react-native/icons/underline";
import Unlink from "lucide-react-native/icons/unlink";
import X from "lucide-react-native/icons/x";
import type { LucideIcon } from "lucide-react-native";
import { StyleSheet, View } from "react-native";

import { blocksLabel } from "@/features/pages/blocks-label";
import { COLORS } from "@/features/pages/editor/menu";
import type { ColorName, EditorCommand, EditorState, StyleName } from "@/features/phone/editor-scene";

import { Glass } from "~/components/glass";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { colors, fonts } from "~/theme";

const STYLES: { name: StyleName; label: string; Icon: LucideIcon }[] = [
  { name: "bold", label: "Pogrubienie", Icon: Bold },
  { name: "italic", label: "Kursywa", Icon: Italic },
  { name: "underline", label: "Podkreślenie", Icon: Underline },
  { name: "strike", label: "Przekreślenie", Icon: Strikethrough },
  { name: "code", label: "Kod", Icon: Code },
];

type Props = {
  state: EditorState;
  isFormat: boolean;
  onFormat: () => void;
  onAdd: () => void;
  onLink: () => void;
  onOptions: () => void;
  onDone: () => void;
  give: (command: EditorCommand) => void;
};

// Over the keyboard
export function FormatBar({ state: { block, styles: marks, link }, isFormat, onFormat, onAdd, onLink, onOptions, onDone, give }: Props) {
  const isTask = block?.type === "checkListItem";
  const isOff = !block;
  return (
    <Glass isDense radius={28} style={styles.bar}>
      <View accessibilityRole="toolbar" accessibilityLabel="Pasek edycji">
        {isFormat && block && (
          <>
            <View style={styles.line}>
              {STYLES.map(({ name, label, Icon }) => (
                <Tool key={name} label={label} Icon={Icon} isOn={marks[name] === true} onPress={() => give({ do: "style", name })} />
              ))}
              <Tool label={link ? "Usuń link" : "Link"} Icon={link ? Unlink : Link} onPress={() => (link ? give({ do: "link", href: null }) : onLink())} />
              <Tool label="Wyczyść formatowanie" Icon={RemoveFormatting} onPress={() => give({ do: "clear" })} />
            </View>
            <Swatches name="textColor" onPick={(color) => give({ do: "color", name: "textColor", color })} />
            <Swatches name="backgroundColor" onPick={(color) => give({ do: "color", name: "backgroundColor", color })} />
            <View style={styles.gap} />
          </>
        )}
        <View style={styles.line}>
          <Tool label="Dodaj blok" Icon={Plus} size={22} disabled={isOff} onPress={onAdd} />
          <Tool label="Format tekstu" Icon={ALargeSmall} size={23} disabled={isOff} isOn={isFormat && !isOff} onPress={onFormat} />
          <Tool label="Zadanie" Icon={SquareCheckBig} disabled={isOff} isOn={isTask} onPress={() => block && give({ do: "turn", ids: [block.id], item: isTask ? "paragraph" : "checkListItem" })} />
          <Tool label="Zmniejsz wcięcie" Icon={ListIndentDecrease} disabled={isOff} onPress={() => give({ do: "nest", by: -1 })} />
          <Tool label="Zwiększ wcięcie" Icon={ListIndentIncrease} disabled={isOff} onPress={() => give({ do: "nest", by: 1 })} />
          <Tool label="Opcje bloku" Icon={Ellipsis} disabled={isOff} onPress={onOptions} />
          <Press accessibilityLabel="Gotowe" onPress={onDone} style={[styles.tool, styles.done]}>
            <Check size={22} color="#ffffff" strokeWidth={2.25} />
          </Press>
        </View>
      </View>
    </Glass>
  );
}

function Tool({ label, Icon, size = 20, isOn = false, disabled, onPress }: { label: string; Icon: LucideIcon; size?: number; isOn?: boolean; disabled?: boolean; onPress: () => void }) {
  return (
    <Press accessibilityLabel={label} accessibilityState={{ selected: isOn, disabled }} disabled={disabled} onPress={onPress} style={[styles.tool, isOn && styles.on, disabled && styles.off]}>
      <Icon size={size} color={isOn ? "#ffffff" : colors.text} />
    </Press>
  );
}

// `value`: the chosen one, in a sheet
export function Swatches({ name, value, onPick }: { name: ColorName; value?: string; onPick: (color: string) => void }) {
  const isText = name === "textColor";
  return (
    <View accessibilityRole={value === undefined ? undefined : "radiogroup"} accessibilityLabel={isText ? "Kolor tekstu" : "Tło"} style={styles.swatches}>
      {COLORS.map((color, i) => (
        <Press
          key={color.id}
          accessibilityRole={value === undefined ? "button" : "radio"}
          accessibilityLabel={isText ? `Kolor tekstu: ${color.name.toLowerCase()}` : `Tło: ${i ? color.name.toLowerCase() : "brak"}`}
          accessibilityState={value === undefined ? undefined : { checked: value === color.id }}
          onPress={() => onPick(color.id)}
          containerStyle={styles.swatchPlace}
          style={styles.swatch}
        >
          <View style={[styles.circle, { backgroundColor: isText ? "#ffffff" : color.background }, value === color.id && styles.chosen]}>
            <Txt color={color.text} maxFontSizeMultiplier={1.2} style={styles.letter}>
              A
            </Txt>
          </View>
        </Press>
      ))}
    </View>
  );
}

export function PickedBar({ ids, give }: { ids: string[]; give: (command: EditorCommand) => void }) {
  const isEmpty = ids.length === 0;
  return (
    <Glass isDense radius={28} style={styles.picked}>
      <Txt variant="bodyStrong" numberOfLines={1} accessibilityLiveRegion="polite" style={styles.count}>
        {isEmpty ? "Zaznacz bloki" : blocksLabel(ids.length)}
      </Txt>
      <Press disabled={isEmpty} onPress={() => give({ do: "duplicate", ids })} style={[styles.word, isEmpty && styles.off]}>
        <Txt variant="bodyStrong">Duplikuj</Txt>
      </Press>
      <Press disabled={isEmpty} onPress={() => give({ do: "remove", ids })} style={[styles.word, isEmpty && styles.off]}>
        <Txt variant="bodyStrong" color={colors.danger}>
          Usuń
        </Txt>
      </Press>
      <Press accessibilityLabel="Zakończ zaznaczanie" onPress={() => give({ do: "pick", ids: null })} style={styles.tool}>
        <X size={20} color={colors.text} />
      </Press>
    </Glass>
  );
}

const styles = StyleSheet.create({
  bar: { padding: 4 },
  line: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  gap: { height: 6 },
  tool: { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center" },
  on: { backgroundColor: colors.text },
  off: { opacity: 0.35 },
  done: { backgroundColor: "#2f5239" },
  swatches: { flexDirection: "row" },
  swatchPlace: { flex: 1 },
  swatch: { height: 44, alignItems: "center", justifyContent: "center" },
  circle: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", boxShadow: "inset 0 0 0 0.5px rgba(24,24,27,0.18)" },
  chosen: { outlineWidth: 2.5, outlineColor: colors.text, outlineOffset: 2, outlineStyle: "solid" },
  letter: { fontFamily: fonts.semibold, fontSize: 16 },
  picked: { height: 58, flexDirection: "row", alignItems: "center", paddingLeft: 18, paddingRight: 6 },
  count: { flex: 1, minWidth: 0 },
  word: { height: 44, justifyContent: "center", paddingHorizontal: 12 },
});
