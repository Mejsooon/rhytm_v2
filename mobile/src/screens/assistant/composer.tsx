import ArrowUp from "lucide-react-native/icons/arrow-up";
import Mic from "lucide-react-native/icons/mic";
import Pencil from "lucide-react-native/icons/pencil";
import Plus from "lucide-react-native/icons/plus";
import Square from "lucide-react-native/icons/square";
import X from "lucide-react-native/icons/x";
import { ScrollView, StyleSheet, TextInput, type TextInputInstance, View } from "react-native";

import { MAX_QUESTION_CHARS } from "@/features/assistant/instructions";

import { Button } from "~/components/button";
import { Card } from "~/components/card";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { colors, fonts } from "~/theme";

export type Chosen = { key: string; label: string; onRemove: () => void };

// What will go along with the question, over the field
export const ChosenLine = ({ items }: { items: Chosen[] }) => (
  <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} style={styles.chosen} contentContainerStyle={styles.chosenBody}>
    {items.map(({ key, label, onRemove }) => (
      <View key={key} style={styles.chip}>
        <Txt style={styles.chipText} numberOfLines={1}>
          {label}
        </Txt>
        <Press onPress={onRemove} accessibilityLabel={`Usuń z rozmowy: ${label}`} style={styles.remove}>
          <X size={16} color={colors.text} />
        </Press>
      </View>
    ))}
  </ScrollView>
);

export const EditingBar = ({ hasLater, onCancel }: { hasLater: boolean; onCancel: () => void }) => (
  <View style={styles.editing}>
    <Pencil size={17} color="#1d3527" />
    <View accessibilityLiveRegion="polite" style={styles.grow}>
      <Txt variant="secondary" color="#1d3527" style={styles.strong}>
        Poprawiasz wiadomość
      </Txt>
      <Txt variant="secondary" color="#1d3527">
        {hasLater ? "Wszystko pod tą wiadomością zniknie, także Twoje późniejsze." : "Odpowiedź powstanie od nowa."}
      </Txt>
    </View>
    <Press onPress={onCancel} style={styles.cancel}>
      <Txt variant="bodyStrong" color="#1d3527" style={styles.cancelText}>
        Anuluj
      </Txt>
    </Press>
  </View>
);

type FieldProps = {
  value: string;
  placeholder: string;
  isAnswering: boolean;
  canSend: boolean;
  field: React.RefObject<TextInputInstance | null>;
  onChange: (text: string) => void;
  onFocus: () => void;
  onAdd: () => void;
  onSend: () => void;
  // null: this account has no voice messages
  onRecord: (() => void) | null;
  onStop: () => void;
};
export function Field({ value, placeholder, isAnswering, canSend, field, onChange, onFocus, onAdd, onSend, onRecord, onStop }: FieldProps) {
  const length = value.trim().length;
  return (
    <>
      {length > MAX_QUESTION_CHARS && (
        <Txt variant="secondary" color={colors.danger} accessibilityRole="alert" style={styles.tooLong}>
          {`Skróć wiadomość: ma ${length} znaków, a może mieć ${MAX_QUESTION_CHARS}.`}
        </Txt>
      )}
      <View style={styles.box}>
        <Press onPress={onAdd} accessibilityLabel="Dodaj dane do rozmowy" style={styles.button}>
          <Plus size={22} color={colors.text} strokeWidth={2.25} />
        </Press>
        <TextInput ref={field} multiline accessibilityLabel="Wiadomość do asystenta" placeholder={placeholder} placeholderTextColor="#75757c" value={value} onChangeText={onChange} onFocus={onFocus} style={styles.input} />
        {isAnswering ? (
          <Press onPress={onStop} accessibilityLabel="Zatrzymaj odpowiedź" style={[styles.button, styles.black]}>
            <Square size={15} color="#ffffff" strokeWidth={3} />
          </Press>
        ) : onRecord && value === "" ? (
          <Press onPress={onRecord} accessibilityLabel="Nagraj głosówkę" style={styles.button}>
            <Mic size={22} color={colors.text} strokeWidth={2.25} />
          </Press>
        ) : (
          <Press onPress={onSend} disabled={!canSend} accessibilityLabel="Wyślij" style={[styles.button, styles.black]}>
            <ArrowUp size={21} color="#ffffff" strokeWidth={2.5} />
          </Press>
        )}
      </View>
    </>
  );
}

export const FootNote = ({ isRecording }: { isRecording?: boolean }) => (
  <Txt variant="caption" color={colors.secondary} style={styles.foot}>
    {isRecording ? "Do 2 minut. Nagranie zamieniamy na tekst i od razu usuwamy." : "Asystent może się mylić. Sprawdzaj ważne rzeczy."}
  </Txt>
);

export const LimitCard = ({ title, text, onPlans }: { title: string; text: string; onPlans: (() => void) | null }) => (
  <Card style={styles.limit}>
    <Txt variant="bodyStrong">{title}</Txt>
    <Txt variant="secondary" color={colors.secondary} style={styles.limitText}>
      {text}
    </Txt>
    {onPlans && <Button label="Porównaj plany" onPress={onPlans} />}
  </Card>
);

export const ConsentCard = ({ text, onPick }: { text: string; onPick: () => void }) => (
  <Card style={styles.consent}>
    <Txt style={styles.consentText}>{text}</Txt>
    <Button label="Wybierz" onPress={onPick} />
  </Card>
);

export function Suggestion({ text, onPress }: { text: string; onPress: () => void }) {
  return (
    <Press onPress={onPress} style={styles.suggestion}>
      <Txt style={styles.grow}>{text}</Txt>
      <ArrowUp size={18} color={colors.chevron} />
    </Press>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  strong: { fontFamily: fonts.semibold },
  chosen: { flexGrow: 0, marginHorizontal: -12, marginBottom: 8 },
  chosenBody: { gap: 8, paddingHorizontal: 12, paddingVertical: 1 },
  chip: { height: 44, flexDirection: "row", alignItems: "center", borderRadius: 22, paddingLeft: 16, backgroundColor: colors.card, boxShadow: "0 0 0 0.5px rgba(24,24,27,0.08)" },
  chipText: { fontFamily: fonts.medium, fontSize: 14, maxWidth: 260 },
  remove: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  editing: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#e2e9e3", borderRadius: 22, paddingVertical: 6, paddingLeft: 16, paddingRight: 4, marginBottom: 8 },
  cancel: { height: 44, paddingHorizontal: 12, justifyContent: "center" },
  cancelText: { fontSize: 15 },
  tooLong: { paddingHorizontal: 16, paddingBottom: 8 },
  box: { flexDirection: "row", alignItems: "flex-end", minHeight: 56, padding: 6, borderRadius: 28, backgroundColor: colors.card, boxShadow: "0 0 0 0.5px rgba(24,24,27,0.1), 0 6px 24px rgba(24,24,27,0.09)" },
  // Eight lines, then it scrolls
  input: { flex: 1, minWidth: 0, minHeight: 44, maxHeight: 205, paddingTop: 10, paddingBottom: 11, paddingHorizontal: 4, fontFamily: fonts.regular, fontSize: 17, lineHeight: 23, color: colors.text, textAlignVertical: "center", outlineWidth: 0 },
  button: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  black: { backgroundColor: colors.text },
  foot: { textAlign: "center", paddingTop: 8 },
  limit: { padding: 16 },
  limitText: { paddingTop: 2, paddingBottom: 12 },
  consent: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 14, paddingHorizontal: 16 },
  consentText: { flex: 1, fontSize: 15, lineHeight: 21 },
  suggestion: { minHeight: 46, borderRadius: 23, backgroundColor: colors.card, paddingVertical: 11, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", gap: 10, boxShadow: "0 0 0 0.5px rgba(24,24,27,0.08)" },
});
