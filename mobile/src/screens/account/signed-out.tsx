import * as IntentLauncher from "expo-intent-launcher";
import { type ComponentRef, useEffect, useRef, useState } from "react";
import { BackHandler, Linking, Platform, Pressable, StyleSheet, TextInput, View } from "react-native";
import Animated from "react-native-reanimated";

import { callAccount } from "~/api/call";
import { addAttempt, clearAttempts, lockedFor } from "~/auth/attempts";
import { useCaptcha } from "~/auth/captcha";
import { openSession } from "~/auth/session";
import { Card } from "~/components/card";
import { Txt } from "~/components/text";
import { useToast } from "~/components/toast";
import { colors, fonts } from "~/theme";

import { AccountFrame, useScene } from "./frame";
import { type Pose, shake } from "./landscape";
import { BigButton, CheckMark, EmailField, ErrorLine, FieldCard, Head, isEmail, LegalLink, PasswordField, PasswordRules, PrivacyNote, RED, rulesMet, Strong, Switcher, TextButton } from "./parts";
import { SocialButtons } from "./social";
import { Welcome } from "./welcome";

type Step = "welcome" | "login" | "register" | "code" | "forgot" | "sent";
const BACK: Record<Exclude<Step, "welcome">, Step> = { login: "welcome", register: "welcome", code: "register", forgot: "login", sent: "forgot" };

const BAD_EMAIL = "To nie wygląda na adres e-mail.";
const NO_CAPTCHA = "Nie udało się potwierdzić, że nie jesteś botem. Spróbuj ponownie.";
const NO_CONNECTION = "Nie udało się połączyć z rhytm. Sprawdź internet i spróbuj ponownie.";
const TOO_MANY = "Za dużo prób, spróbuj za chwilę.";
const LEAKED = "To hasło wystąpiło w wyciekach danych. Wybierz inne.";
// A server that does not take the arguments knows better what an address is
const problemOf = (code: string) => (code === "arguments" ? BAD_EMAIL : NO_CONNECTION);
const CODE_LIFE_S = 3600;
const RESEND_S = 60;

type Ask = () => Promise<string | null>;
type StepProps = { email: string; setEmail: (email: string) => void; go: (step: Step) => void; ask: Ask };

// False once the user has left the step that asked
function useIsHere() {
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  return () => here.current;
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

// Seconds since `from`, while the screen needs them
function useSeconds(from: number, until: number): number {
  const [now, setNow] = useState(() => Date.now());
  const seconds = Math.max(0, Math.floor((now - from) / 1000));
  const isRunning = seconds < until;
  useEffect(() => {
    if (!isRunning) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [isRunning, from]);
  return seconds;
}

function openMail(onFail: () => void) {
  const opening = Platform.OS === "android" ? IntentLauncher.startActivityAsync("android.intent.action.MAIN", { category: "android.intent.category.APP_EMAIL" }) : Linking.openURL("message://");
  opening.catch(onFail);
}

export function SignedOut() {
  const [step, setStep] = useState<Step>("welcome");
  const [email, setEmail] = useState("");
  // Only in memory, for the time between the form and the code
  const [password, setPassword] = useState("");
  const [sentAt, setSentAt] = useState(0);
  const { ask, cancel, view } = useCaptcha();

  useEffect(() => {
    if (step === "welcome") return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      setStep(BACK[step]);
      return true;
    });
    return () => subscription.remove();
  }, [step]);

  if (step === "welcome") return <Welcome onRegister={() => setStep("register")} onLogin={() => setStep("login")} />;

  const go = (next: Step) => {
    cancel();
    if (next === "code" || next === "sent") setSentAt(Date.now());
    setStep(next);
  };
  const props: StepProps = { email, setEmail, go, ask };
  return (
    <View style={styles.fill}>
      <AccountFrame name={step} top={step === "register" ? 206 : 226} onBack={() => go(BACK[step])}>
        {step === "login" && <Login {...props} />}
        {step === "register" && <Register {...props} password={password} setPassword={setPassword} />}
        {step === "code" && <Code {...props} password={password} sentAt={sentAt} onSent={() => setSentAt(Date.now())} />}
        {step === "forgot" && <Forgot {...props} />}
        {step === "sent" && <Sent {...props} sentAt={sentAt} onSent={() => setSentAt(Date.now())} />}
      </AccountFrame>
      {view}
    </View>
  );
}

const passwordPose = (field: "email" | "password" | null, isShown: boolean): Pose => (field === "password" ? (isShown ? "peek" : "cover") : "watch");

function Login({ email, setEmail, go, ask }: StepProps) {
  const [password, setPassword] = useState("");
  const [isShown, setShown] = useState(false);
  const [field, setField] = useState<"email" | "password" | null>(null);
  const [error, setError] = useState<{ text: string; isWrong: boolean } | null>(null);
  const [isBusy, setBusy] = useState(false);
  const [lockStart, setLockStart] = useState(() => ({ at: Date.now(), left: lockedFor() }));
  const left = Math.max(0, lockStart.left - useSeconds(lockStart.at, lockStart.left));
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);

  const isWrong = error?.isWrong ?? false;
  const scene: [number, Pose, boolean] =
    left > 0 ? [Math.max(0, 1 - left / 300) * 0.6, "sleep", false] : isWrong ? [0.42, "sad", true] : [0.66 + (isEmail(email) ? 0.16 : 0) + (password ? 0.1 : 0), passwordPose(field, isShown), false];
  useScene(...scene);

  const change = (set: (text: string) => void) => (text: string) => {
    set(text);
    setError(null);
  };
  const fail = (text: string, wrong = false) => setError({ text, isWrong: wrong });

  async function submit() {
    if (isBusy || !email.trim() || !password) return;
    if (!isEmail(email)) return fail(BAD_EMAIL);
    setBusy(true);
    const captcha = await ask();
    if (!captcha) fail(NO_CAPTCHA);
    else {
      const answer = await callAccount("signIn", { email: email.trim(), password, captcha });
      if (!answer.ok) fail(problemOf(answer.code));
      else if (answer.result.ok) {
        clearAttempts();
        if (!(await openSession(answer.result))) fail(NO_CONNECTION);
      } else if (answer.result.reason === "password") {
        const attempts = addAttempt();
        if (attempts === 0) {
          setPassword("");
          setError(null);
          setLockStart({ at: Date.now(), left: lockedFor() });
        } else fail(`Nieprawidłowy e-mail albo hasło. Po 5 nieudanych próbach zablokujemy logowanie na 5 minut. ${attempts === 1 ? "Została 1 próba." : `Zostały ${attempts} próby.`}`, true);
      } else fail({ many: TOO_MANY, captcha: NO_CAPTCHA, failed: NO_CONNECTION }[answer.result.reason]);
    }
    setBusy(false);
  }

  return (
    <>
      <Head title="Zaloguj się">Wróć do swojego planu tygodnia.</Head>
      {left > 0 ? (
        <>
          <Card style={styles.lock}>
            <View style={styles.lockHead}>
              <Txt variant="bodyStrong">Za dużo nieudanych prób</Txt>
              <Txt variant="mono" style={styles.timer} accessibilityRole="timer">
                {clock(left).padStart(5, "0")}
              </Txt>
            </View>
            <Txt variant="secondary" color={colors.secondary} style={styles.lockText}>
              Było 5 nieudanych prób na tym telefonie. Odczekaj albo ustaw nowe hasło.
            </Txt>
          </Card>
          <BigButton label="Ustaw nowe hasło" onPress={() => go("forgot")} />
        </>
      ) : (
        <View style={styles.form}>
          <FieldCard isWrong={isWrong}>
            <EmailField editable={!isBusy} value={email} onChangeText={change(setEmail)} onFocusChange={(on) => setField(on ? "email" : null)} returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => passwordRef.current?.focus()} />
            <PasswordField editable={!isBusy} ref={passwordRef} isNext value={password} onChangeText={change(setPassword)} isShown={isShown} onToggle={() => setShown(!isShown)} onFocusChange={(on) => setField(on ? "password" : null)} returnKeyType="go" onSubmitEditing={submit} />
          </FieldCard>
          {error && <ErrorLine>{error.text}</ErrorLine>}
          <BigButton label="Zaloguj się" onPress={submit} disabled={isBusy || !email.trim() || !password} style={styles.submit} />
          <TextButton label="Nie pamiętasz hasła?" onPress={() => go("forgot")} style={styles.under} />
        </View>
      )}
      <View style={styles.space} />
      <Txt variant="secondary" color={colors.secondary} style={styles.or}>
        albo zaloguj się przez
      </Txt>
      <SocialButtons disabled={isBusy} />
      <View style={styles.switcher}>
        <Switcher question="Nie masz konta?" label="Załóż konto" onPress={() => go("register")} />
      </View>
    </>
  );
}

function Register({ email, setEmail, go, ask, password, setPassword }: StepProps & { password: string; setPassword: (password: string) => void }) {
  const [isShown, setShown] = useState(false);
  const isHere = useIsHere();
  const [terms, setTerms] = useState(false);
  const [field, setField] = useState<"email" | "password" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setBusy] = useState(false);
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);
  const rules = rulesMet(password, email);
  const met = [isEmail(email), rules[0], rules[1], terms].filter(Boolean).length / 4;
  useScene(0.06 + 0.84 * met, field ? passwordPose(field, isShown) : "wave");

  const change = (set: (text: string) => void) => (text: string) => {
    set(text);
    setError(null);
  };
  const isReady = email.trim() !== "" && rules.every(Boolean) && terms;

  async function submit() {
    if (isBusy || !isReady) return;
    if (!isEmail(email)) return setError(BAD_EMAIL);
    setBusy(true);
    const captcha = await ask();
    if (!captcha) setError(NO_CAPTCHA);
    else {
      const answer = await callAccount("signUp", { email: email.trim(), password, terms: true, captcha });
      if (!answer.ok) setError(problemOf(answer.code));
      else if (answer.result.ok) return isHere() ? go("code") : undefined;
      else setError({ leaked: LEAKED, captcha: NO_CAPTCHA, failed: "Nie udało się założyć konta. Spróbuj ponownie." }[answer.result.reason]);
    }
    setBusy(false);
  }

  return (
    <>
      <Head title="Załóż konto">Plan Free, bez karty. Zajmie około 2 minut.</Head>
      <View style={styles.formTight}>
        <FieldCard>
          <EmailField editable={!isBusy} value={email} onChangeText={change(setEmail)} onFocusChange={(on) => setField(on ? "email" : null)} returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => passwordRef.current?.focus()} />
          <PasswordField editable={!isBusy} ref={passwordRef} isNew isNext value={password} onChangeText={change(setPassword)} isShown={isShown} onToggle={() => setShown(!isShown)} onFocusChange={(on) => setField(on ? "password" : null)} returnKeyType="done" />
        </FieldCard>
        {error && <ErrorLine>{error}</ErrorLine>}
        <PasswordRules password={password} email={email} />
        <View style={styles.terms}>
          <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: terms }} accessibilityLabel="Akceptuję regulamin" onPress={() => setTerms(!terms)} style={styles.termsBox}>
            <CheckMark on={terms} />
          </Pressable>
          <Txt style={styles.termsText}>
            Akceptuję <LegalLink to="regulamin" />
          </Txt>
        </View>
        <BigButton label="Załóż konto" onPress={submit} disabled={isBusy || !isReady} />
      </View>
      <PrivacyNote style={styles.privacy} />
      <View style={styles.space} />
      <Switcher question="Masz już konto?" label="Zaloguj się" onPress={() => go("login")} />
    </>
  );
}

// Asks for another e-mail. Null = sent.
async function sendAgain(name: "sendCode" | "sendReset", email: string, ask: Ask): Promise<string | null> {
  const captcha = await ask();
  if (!captcha) return NO_CAPTCHA;
  const answer = await callAccount(name, { email: email.trim(), captcha });
  return !answer.ok ? problemOf(answer.code) : answer.result.ok ? null : NO_CAPTCHA;
}

function Resend({ seconds, onPress, disabled }: { seconds: number; onPress: () => void; disabled: boolean }) {
  const wait = RESEND_S - seconds;
  return <TextButton label={`Wyślij ponownie${wait > 0 ? ` za ${clock(wait)}` : ""}`} disabled={disabled || wait > 0} onPress={onPress} hasClock={wait > 0} style={styles.resend} />;
}

function Code({ email, password, go, ask, sentAt, onSent }: StepProps & { password: string; sentAt: number; onSent: () => void }) {
  const toast = useToast();
  const [code, setCode] = useState("");
  const [isFocused, setFocused] = useState(false);
  const [error, setError] = useState<{ text: string; isWrong: boolean } | null>(null);
  const [isBusy, setBusy] = useState(false);
  const seconds = useSeconds(sentAt, CODE_LIFE_S);
  const isExpired = seconds >= CODE_LIFE_S;
  const isWrong = error?.isWrong ?? false;
  useScene(isExpired ? 0.14 : isWrong ? 0.3 : 0.34 + code.length * 0.1, isExpired ? "sleep" : isWrong ? "sad" : "watch", isWrong);

  async function confirm(full: string) {
    setBusy(true);
    const answer = await callAccount("confirmCode", { email: email.trim(), code: full, password });
    if (!answer.ok) setError({ text: NO_CONNECTION, isWrong: false });
    else if (answer.result.ok) {
      if (await openSession(answer.result)) return;
      setError({ text: "Konto działa, ale nie udało się zalogować. Wróć i zaloguj się.", isWrong: false });
    } else if (answer.result.reason === "code") setError({ text: "Ten kod nie pasuje. Sprawdź cyfry i wpisz go jeszcze raz.", isWrong: true });
    else if (answer.result.reason === "many") setError({ text: TOO_MANY, isWrong: false });
    else setError({ text: "E-mail jest potwierdzony, ale hasło się nie zapisało. Ustaw nowe na ekranie logowania.", isWrong: false });
    setCode("");
    setBusy(false);
  }

  function type(text: string) {
    if (isBusy) return;
    const digits = text.replace(/\D/g, "").slice(0, 6);
    setCode(digits);
    setError(null);
    if (digits.length === 6) void confirm(digits);
  }

  async function resend() {
    setBusy(true);
    const problem = await sendAgain("sendCode", email, ask);
    setBusy(false);
    if (problem) return setError({ text: problem, isWrong: false });
    setError(null);
    setCode("");
    onSent();
    toast("Wysłaliśmy nowy kod");
  }

  return (
    <>
      <Head title="Wpisz kod z e-maila">
        Wysłaliśmy 6 cyfr na <Strong>{email.trim()}</Strong>. Kod działa godzinę.
      </Head>
      <Animated.View style={[styles.code, isWrong && shake]}>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <View key={i} style={[styles.digit, i === 3 && styles.fourth, isFocused && i === code.length && styles.digitOn, isWrong && styles.digitWrong]}>
            <Txt style={styles.digitText}>{code[i] ?? ""}</Txt>
          </View>
        ))}
        <TextInput
          accessibilityLabel="Kod z e-maila, 6 cyfr"
          value={code}
          onChangeText={type}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          autoFocus
          editable={!isExpired}
          keyboardType="number-pad"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          caretHidden
          style={styles.codeInput}
        />
      </Animated.View>
      {error && !isExpired && <ErrorLine>{error.text}</ErrorLine>}
      {isExpired ? (
        <>
          <ErrorLine>{error?.text ?? "Ten kod już wygasł. Nowy przyjdzie na ten sam adres."}</ErrorLine>
          <BigButton label="Wyślij nowy kod" onPress={resend} disabled={isBusy} style={styles.submit} />
        </>
      ) : (
        <Resend seconds={seconds} onPress={resend} disabled={isBusy} />
      )}
      <TextButton label="Zmień adres e-mail" onPress={() => go("register")} />
      {!isExpired && !isFocused && (
        <>
          <Txt variant="secondary" color={colors.secondary} style={styles.hint}>
            Link z wiadomości działa tak samo jak kod.
          </Txt>
          <TextButton label="Otwórz Mail" onPress={() => openMail(() => toast("Nie udało się otworzyć poczty."))} />
        </>
      )}
    </>
  );
}

function Forgot({ email, setEmail, go, ask }: StepProps) {
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setBusy] = useState(false);
  const isHere = useIsHere();
  useScene(isEmail(email) ? 0.5 : 0.3, "watch");

  async function submit() {
    if (isBusy || !email.trim()) return;
    if (!isEmail(email)) return setError(BAD_EMAIL);
    setBusy(true);
    const problem = await sendAgain("sendReset", email, ask);
    if (!problem) return isHere() ? go("sent") : undefined;
    setError(problem);
    setBusy(false);
  }

  return (
    <>
      <Head title="Nie pamiętasz hasła?">Wyślemy link do ustawienia nowego. Działa godzinę i tylko raz.</Head>
      <View style={styles.form}>
        <FieldCard>
          <EmailField
            editable={!isBusy}
            value={email}
            onChangeText={(text) => {
              setEmail(text);
              setError(null);
            }}
            returnKeyType="send"
            onSubmitEditing={submit}
          />
        </FieldCard>
        {error && <ErrorLine>{error}</ErrorLine>}
        <BigButton label="Wyślij link" onPress={submit} disabled={isBusy || !email.trim()} style={styles.submit} />
      </View>
    </>
  );
}

function Sent({ email, ask, sentAt, onSent }: StepProps & { sentAt: number; onSent: () => void }) {
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setBusy] = useState(false);
  const seconds = useSeconds(sentAt, RESEND_S);
  useScene(0.5, "wave");

  async function resend() {
    setBusy(true);
    const problem = await sendAgain("sendReset", email, ask);
    setBusy(false);
    setError(problem);
    if (problem) return;
    onSent();
    toast("Wysłaliśmy nowy link");
  }

  return (
    <>
      {/* shortcut: the board says "Otwórz go na tym telefonie, a wrócisz prosto tutaj", which needs links that open the
          app (package 30) */}
      <Head title="Sprawdź skrzynkę">
        Jeśli konto z adresem <Strong>{email.trim()}</Strong> istnieje, link już tam jest. Otwórz go, ustaw nowe hasło i wróć tu się zalogować.
      </Head>
      {error && <ErrorLine>{error}</ErrorLine>}
      <BigButton label="Otwórz Mail" onPress={() => openMail(() => toast("Nie udało się otworzyć poczty."))} style={styles.mail} />
      <Resend seconds={seconds} onPress={resend} disabled={isBusy} />
      <Txt variant="secondary" color={colors.secondary} style={styles.spam}>
        Nie widzisz wiadomości? Zajrzyj do spamu.
      </Txt>
    </>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  form: { paddingTop: 18 },
  formTight: { paddingTop: 16 },
  submit: { marginTop: 16 },
  under: { marginTop: 4 },
  space: { flex: 1, minHeight: 16 },
  or: { textAlign: "center", paddingBottom: 10 },
  switcher: { paddingTop: 8 },
  lock: { marginTop: 18, marginBottom: 14, padding: 18 },
  lockHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  lockText: { paddingTop: 6 },
  timer: { fontFamily: fonts.monoStrong, fontSize: 24, lineHeight: 24, letterSpacing: -0.48 },
  terms: { flexDirection: "row", alignItems: "center", gap: 3, minHeight: 48, marginTop: 6, marginBottom: 8 },
  termsBox: { width: 44, height: 44, marginLeft: -5, alignItems: "center", justifyContent: "center" },
  termsText: { fontSize: 15, lineHeight: 20 },
  privacy: { paddingTop: 12 },
  code: { flexDirection: "row", gap: 8, marginTop: 20 },
  digit: { flex: 1, height: 62, borderRadius: 16, backgroundColor: "#ffffff", boxShadow: "0 0 0 0.5px rgba(24,24,27,0.12), 0 1px 2px rgba(24,24,27,0.04)", alignItems: "center", justifyContent: "center" },
  fourth: { marginLeft: 8 },
  digitOn: { boxShadow: `0 0 0 2px ${colors.text}` },
  digitWrong: { boxShadow: `0 0 0 1.5px ${RED}` },
  digitText: { fontFamily: fonts.semibold, fontSize: 26, lineHeight: 32 },
  codeInput: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, opacity: 0.02, color: "transparent", fontSize: 16 },
  resend: { marginTop: 8 },
  hint: { textAlign: "center", paddingTop: 14 },
  mail: { marginTop: 20 },
  spam: { textAlign: "center", paddingTop: 6 },
});
