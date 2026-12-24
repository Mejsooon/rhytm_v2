import Check from "lucide-react-native/icons/check";
import CircleAlert from "lucide-react-native/icons/circle-alert";
import Eye from "lucide-react-native/icons/eye";
import EyeOff from "lucide-react-native/icons/eye-off";
import { type ComponentProps, createContext, useContext, useState } from "react";
import { Linking, Pressable, StyleSheet, Text, TextInput, type TextInputProps, View, type ViewStyle } from "react-native";
import Animated from "react-native-reanimated";

import { checkPasswordRules, passwordStrength, withoutEmailName } from "@/lib/auth/password-rules";

import { ORIGIN } from "~/api/call";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { colors, fonts, radius, shadow } from "~/theme";

import { shake } from "./landscape";

export const RED = "#b42318";
const HINT = "#75757c";
const BODY = colors.closeIcon;

// The server checks the address again
export const isEmail = (text: string) => /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(text.trim());

export function Head({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View>
      <Txt variant="screenTitle" accessibilityRole="header">
        {title}
      </Txt>
      <Txt color={BODY} style={styles.lead}>
        {children}
      </Txt>
    </View>
  );
}

export const Strong = ({ children }: { children: React.ReactNode }) => <Txt style={styles.strong}>{children}</Txt>;

export function BigButton({ label, onPress, disabled, icon, kind = "primary", style }: { label: string; onPress: () => void; disabled?: boolean; icon?: React.ReactNode; kind?: "primary" | "outline"; style?: ViewStyle }) {
  return (
    <Press onPress={onPress} disabled={disabled} accessibilityState={{ disabled }} style={[styles.button, kind === "outline" && styles.outline, style]}>
      {icon}
      <Txt variant="bodyStrong" color={kind === "primary" ? "#ffffff" : colors.text}>
        {label}
      </Txt>
    </Press>
  );
}

export function TextButton({ label, onPress, disabled, isStrong, hasClock, style }: { label: string; onPress: () => void; disabled?: boolean; isStrong?: boolean; hasClock?: boolean; style?: ViewStyle }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled }} onPress={onPress} disabled={disabled} style={({ pressed }) => [styles.textButton, pressed && styles.pressed, style]}>
      <Txt color={disabled ? colors.secondary : colors.greenDark} style={{ fontFamily: isStrong ? fonts.semibold : fonts.medium, fontVariant: hasClock ? ["tabular-nums"] : undefined }}>
        {label}
      </Txt>
    </Pressable>
  );
}

// "Nie masz konta? Załóż konto" at the bottom of a form
export function Switcher({ question, label, onPress }: { question: string; label: string; onPress: () => void }) {
  return (
    <View style={styles.switcher}>
      <Txt color={BODY}>{question}</Txt>
      <TextButton label={label} onPress={onPress} isStrong style={{ paddingHorizontal: 4 }} />
    </View>
  );
}

// A plain Text, so that it takes the size of the sentence around it
export function LegalLink({ to }: { to: "regulamin" | "prywatnosc" }) {
  return (
    <Text accessibilityRole="link" onPress={() => void Linking.openURL(`${ORIGIN}/${to}`)} style={styles.link}>
      {to === "regulamin" ? "regulamin" : "polityka prywatności"}
    </Text>
  );
}

export function PrivacyNote({ style }: { style?: ViewStyle }) {
  return (
    <Txt variant="secondary" color={colors.secondary} style={[styles.center, style]}>
      Co robimy z danymi, opisuje <LegalLink to="prywatnosc" />.
    </Txt>
  );
}

const CardFocus = createContext<(on: boolean) => void>(() => {});

// Fields in one white card, with a green edge while writing and a red one after an error
export function FieldCard({ children, isWrong }: { children: React.ReactNode; isWrong?: boolean }) {
  const [focused, setFocused] = useState(false);
  const edge = focused ? `0 0 0 1.5px ${colors.green}` : isWrong ? `0 0 0 1.5px ${RED}` : shadow.card;
  return (
    <Animated.View style={[styles.card, { boxShadow: edge }, isWrong && shake]}>
      <CardFocus value={setFocused}>{children}</CardFocus>
    </Animated.View>
  );
}

type FieldProps = Omit<TextInputProps, "style"> & { ref?: ComponentProps<typeof TextInput>["ref"]; label: string; isNext?: boolean; trailing?: React.ReactNode; onFocusChange?: (on: boolean) => void };

function Field({ label, isNext, trailing, onFocusChange, ...input }: FieldProps) {
  const setCardFocus = useContext(CardFocus);
  const change = (on: boolean) => {
    setCardFocus(on);
    onFocusChange?.(on);
  };
  return (
    <View style={styles.field}>
      {isNext && <View style={styles.line} />}
      <Txt style={styles.label} importantForAccessibility="no" accessibilityElementsHidden>
        {label}
      </Txt>
      <TextInput accessibilityLabel={label} placeholderTextColor={HINT} onFocus={() => change(true)} onBlur={() => change(false)} {...input} style={styles.input} />
      {trailing}
    </View>
  );
}

export function EmailField(props: Omit<FieldProps, "label">) {
  return <Field label="E-mail" placeholder="ty@przyklad.pl" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="username" maxLength={254} {...props} />;
}

export function PasswordField({ isShown, onToggle, isNew, ...props }: Omit<FieldProps, "label"> & { isShown: boolean; onToggle: () => void; isNew?: boolean }) {
  const Icon = isShown ? EyeOff : Eye;
  return (
    <Field
      label="Hasło"
      placeholder={isNew ? "min. 10 znaków" : undefined}
      secureTextEntry={!isShown}
      autoCapitalize="none"
      autoCorrect={false}
      autoComplete={isNew ? "new-password" : "current-password"}
      textContentType={isNew ? "newPassword" : "password"}
      maxLength={1000}
      {...props}
      trailing={
        <Pressable accessibilityRole="button" accessibilityLabel={isShown ? "Ukryj hasło" : "Pokaż hasło"} onPress={onToggle} style={styles.eye}>
          <Icon size={20} color={colors.secondary} strokeWidth={1.9} />
        </Pressable>
      }
    />
  );
}

export function ErrorLine({ children }: { children: string }) {
  return (
    <View style={styles.error} accessibilityRole="alert" accessibilityLiveRegion="polite">
      <CircleAlert size={16} color={RED} style={styles.errorIcon} />
      <Txt variant="secondary" color={RED} style={styles.fill}>
        {children}
      </Txt>
    </View>
  );
}

export function rulesMet(password: string, email: string): boolean[] {
  const rules = checkPasswordRules(password);
  return [rules.minLength, rules.lettersAndDigits, withoutEmailName(password, email)];
}

const RULES = ["10 znaków", "Litera i cyfra", "Bez nazwy z e-maila"];
const STRENGTH = ["", RED, "#d08a2a", "#86b394", colors.green];

export function PasswordRules({ password, email }: { password: string; email: string }) {
  const score = passwordStrength(password, email);
  return (
    <View>
      <View style={styles.bars}>
        {[1, 2, 3, 4].map((i) => (
          <View key={i} style={[styles.bar, i <= score && { backgroundColor: STRENGTH[score] }]} />
        ))}
      </View>
      <View style={styles.rules}>
        {rulesMet(password, email).map((met, i) => (
          <View key={RULES[i]} style={styles.rule} accessible accessibilityLabel={`${RULES[i]}: ${met ? "spełnione" : "brakuje"}`}>
            <View style={[styles.dot, met && styles.dotMet]}>{met && <Check size={10} color="#ffffff" strokeWidth={3} />}</View>
            <Txt variant="secondary" color={met ? colors.greenDark : colors.secondary}>
              {RULES[i]}
            </Txt>
          </View>
        ))}
      </View>
    </View>
  );
}

export function CheckMark({ on }: { on: boolean }) {
  return <View style={[styles.check, on && styles.checkOn]}>{on && <Check size={16} color="#ffffff" strokeWidth={3} />}</View>;
}

const styles = StyleSheet.create({
  lead: { paddingTop: 4 },
  strong: { fontFamily: fonts.semibold },
  button: { minHeight: 56, borderRadius: 28, paddingHorizontal: 20, flexDirection: "row", gap: 9, alignItems: "center", justifyContent: "center", backgroundColor: colors.text },
  outline: { backgroundColor: "#ffffff", boxShadow: "0 0 0 1px #d6d6d8" },
  textButton: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  pressed: { opacity: 0.6 },
  switcher: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  link: { fontFamily: fonts.medium, color: colors.greenDark, textDecorationLine: "underline" },
  center: { textAlign: "center" },
  card: { backgroundColor: colors.card, borderRadius: radius.card },
  field: { flexDirection: "row", alignItems: "center", minHeight: 56, paddingHorizontal: 16 },
  line: { position: "absolute", top: 0, left: 16, right: 16, height: StyleSheet.hairlineWidth, backgroundColor: colors.line },
  label: { width: 70, fontFamily: fonts.medium },
  input: { flex: 1, minWidth: 0, height: 54, padding: 0, fontFamily: fonts.regular, fontSize: 17, color: colors.text },
  eye: { width: 44, height: 44, marginRight: -12, alignItems: "center", justifyContent: "center" },
  error: { flexDirection: "row", gap: 7, paddingTop: 10, paddingHorizontal: 4 },
  errorIcon: { marginTop: 2 },
  fill: { flex: 1 },
  bars: { flexDirection: "row", gap: 5, paddingTop: 12, paddingHorizontal: 4 },
  bar: { flex: 1, height: 4, borderRadius: 2, backgroundColor: "#dcdcdb" },
  rules: { flexDirection: "row", flexWrap: "wrap", rowGap: 4, columnGap: 14, paddingTop: 10, paddingHorizontal: 4 },
  rule: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 20 },
  dot: { width: 16, height: 16, borderRadius: 8, backgroundColor: "#e3e3e2", alignItems: "center", justifyContent: "center" },
  dotMet: { backgroundColor: colors.green },
  check: { width: 26, height: 26, borderRadius: 13, borderWidth: 1.75, borderColor: "#a5a5ab", alignItems: "center", justifyContent: "center" },
  checkOn: { backgroundColor: colors.green, borderColor: colors.green },
});
