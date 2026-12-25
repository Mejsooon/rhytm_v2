import Copy from "lucide-react-native/icons/copy";
import RefreshCw from "lucide-react-native/icons/refresh-cw";
import { useEffect, useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";

import { generatePassword, type GeneratorOptions } from "@/features/passwords/generator";
import { type Entry, newEntryCategory, type PasswordsData } from "@/features/passwords/model";

import { Button } from "~/components/button";
import { Card, CardList } from "~/components/card";
import { Chip, ChipLine } from "~/components/choices";
import { Press } from "~/components/press";
import type { SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { Toggle } from "~/components/toggle";
import { Form, TextArea } from "~/screens/learn/look";
import { colors, fonts } from "~/theme";

import { ErrorText, LineField, Plain, RoundIcon, SECRET_INPUT, SecretField, Slider, Strength } from "./look";
import { categoryProblem, sameAs } from "./model";
import { usePasswords } from "./provider";

const GENERATOR: GeneratorOptions = { length: 18, upper: true, digits: true, symbols: true };

export type EntryDraft = {
  // null: a new one
  entry: Entry | null;
  // What it holds now, decrypted; null when it cannot be read
  stored: { password: string | null; note: string | null };
  service: string;
  url: string;
  login: string;
  password: string;
  note: string;
  categoryId: string;
  tfa: boolean;
  isShown: boolean;
  generator: GeneratorOptions;
  isGenerating: boolean;
  // The name of a new category being typed
  newCategory: string | null;
  isCategoryTried: boolean;
};
export type FreshDraft = { entry: Entry; password: string; generator: GeneratorOptions };

const FORM = { generator: GENERATOR, isGenerating: false, newCategory: null, isCategoryTried: false };
export const newDraft = (data: PasswordsData, tab: string | null): EntryDraft => ({ ...FORM, entry: null, stored: { password: "", note: "" }, service: "", url: "", login: "", password: generatePassword(GENERATOR), note: "", categoryId: newEntryCategory(data, tab), tfa: false, isShown: true });
export const editDraft = (entry: Entry, stored: EntryDraft["stored"]): EntryDraft => ({ ...FORM, entry, stored, service: entry.service, url: entry.url, login: entry.login, password: stored.password ?? "", note: stored.note ?? "", categoryId: entry.categoryId, tfa: entry.tfa, isShown: false });
export const freshDraft = (entry: Entry): FreshDraft => ({ entry, password: generatePassword(GENERATOR), generator: GENERATOR });

// The entry changed elsewhere while its form was open: what was not touched here follows it
export function rebased(draft: EntryDraft, entry: Entry, stored: EntryDraft["stored"]): EntryDraft {
  const before = draft.entry;
  if (!before) return draft;
  const pick = <Value,>(typed: Value, old: Value, now: Value) => (typed === old ? now : typed);
  const pickSecret = (key: "password" | "note") => (draft[key] === (draft.stored[key] ?? "") ? (stored[key] ?? "") : draft[key]);
  return { ...draft, entry, stored, service: pick(draft.service, before.service, entry.service), url: pick(draft.url, before.url, entry.url), login: pick(draft.login, before.login, entry.login), categoryId: pick(draft.categoryId, before.categoryId, entry.categoryId), tfa: pick(draft.tfa, before.tfa, entry.tfa), password: pickSecret("password"), note: pickSecret("note") };
}

// What is still missing, or "". What was empty before may stay so.
export function entryProblem({ entry, stored, service, login, password }: EntryDraft): string {
  if (!service.trim() && !(entry && !entry.service.trim())) return "Wpisz nazwę serwisu";
  if (!login.trim() && !(entry && !entry.login.trim())) return "Wpisz login";
  return password === "" && !(entry && !stored.password) ? "Wpisz albo wygeneruj hasło" : "";
}

const LineRow = ({ label, onPress }: { label: string; onPress: () => void }) => (
  <Press onPress={onPress} style={styles.row}>
    <Txt color={colors.link} style={styles.strong}>
      {label}
    </Txt>
  </Press>
);

const LengthRow = ({ value, onChange }: { value: number; onChange: (length: number) => void }) => (
  <View style={styles.length}>
    <View style={styles.lengthHead}>
      <Txt>Długość</Txt>
      <Txt variant="bodyStrong">{value}</Txt>
    </View>
    <Slider label="Długość hasła" min={8} max={32} value={value} onChange={onChange} />
  </View>
);
const SETS = [
  { key: "upper", label: "Wielkie litery" },
  { key: "digits", label: "Cyfry" },
  { key: "symbols", label: "Symbole" },
] as const;
// A list, because a card draws its lines between its own children
const generatorRows = (options: GeneratorOptions, onChange: (options: GeneratorOptions) => void) => [
  <LengthRow key="length" value={options.length} onChange={(length) => onChange({ ...options, length })} />,
  ...SETS.map(({ key, label }) => <Toggle key={key} inCard="low" label={label} isOn={options[key]} onChange={(isOn) => onChange({ ...options, [key]: isOn })} />),
];

// The names of the entries with the same password
function useSame(password: string, exceptId: string | null): string {
  const { data, checks, print } = usePasswords();
  const [found, setFound] = useState<{ password: string; print: string } | null>(null);
  useEffect(() => {
    if (!password) return;
    let isCurrent = true;
    void print
      .then((make) => make(password))
      .then((made) => isCurrent && setFound({ password, print: made }))
      .catch(() => {});
    return () => {
      isCurrent = false;
    };
  }, [password, print]);
  return password && found?.password === password ? sameAs(found.print, data.entries, checks, exceptId) : "";
}

type EntryProps = { draft: EntryDraft; change: (next: Partial<EntryDraft>) => void; close: () => void };
export const entryParts = (props: EntryProps): SheetParts => (props.draft.entry ? { title: "Edytuj", isTall: "fit", body: <EntryForm {...props} /> } : { title: "Nowe hasło", subtitle: "Zaszyfrujemy je na tym telefonie.", isTall: "fit", body: <EntryForm {...props} /> });
function EntryForm({ draft, change, close }: EntryProps) {
  const { data, actions, catchUp } = usePasswords();
  const save = async () => (await actions.save(draft, close)) || catchUp();
  const same = useSame(draft.password, draft.entry?.id ?? null);
  const draw = (generator: GeneratorOptions) => change({ generator, password: generatePassword(generator), isShown: true });
  const { newCategory } = draft;
  const newProblem = newCategory === null ? "" : categoryProblem(newCategory, data.categories, null);
  const addCategory = () => {
    if (newCategory === null) return;
    if (newProblem) return change({ isCategoryTried: true });
    void actions.addCategory(newCategory.trim(), (categoryId) => change({ categoryId, newCategory: null, isCategoryTried: false }));
  };
  return (
    <Form problem={entryProblem(draft)} label={draft.entry ? "Zapisz zmiany" : "Dodaj do sejfu"} onSave={() => void save()}>
      <CardList>
        <LineField label="Serwis" placeholder="Serwis, np. Notion" value={draft.service} onChangeText={(service) => change({ service })} />
        <LineField label="Adres strony" placeholder="Adres strony" inputMode="url" autoCapitalize="none" value={draft.url} onChangeText={(url) => change({ url })} />
        <LineField label="Login" placeholder="Login albo e-mail" autoCapitalize="none" value={draft.login} onChangeText={(login) => change({ login })} />
      </CardList>
      <SecretField value={draft.password} isShown={draft.isShown} onShow={() => change({ isShown: !draft.isShown })} onChange={(password) => change({ password })} />
      <Strength password={draft.password} empty="wpisz hasło albo je wygeneruj" />
      {same !== "" && <ErrorText>{`To samo hasło masz już w: ${same}.`}</ErrorText>}
      <CardList>
        {[
          <Press key="open" accessibilityState={{ expanded: draft.isGenerating }} onPress={() => (draft.isGenerating ? change({ isGenerating: false }) : change({ isGenerating: true, password: generatePassword(draft.generator), isShown: true }))} style={[styles.row, styles.generator]}>
            <RefreshCw size={20} color={colors.link} />
            <Txt color={colors.link} style={styles.strong}>
              Generator
            </Txt>
          </Press>,
          ...(draft.isGenerating ? [...generatorRows(draft.generator, draw), <LineRow key="again" label="Wylosuj inne" onPress={() => draw(draft.generator)} />] : []),
        ]}
      </CardList>
      <ChipLine label="Kategoria" first={data.categories.findIndex(({ id }) => id === draft.categoryId)}>
        {[
          ...data.categories.map(({ id, name }) => <Chip key={id} isWhite role="radio" label={name} isOn={id === draft.categoryId} onPress={() => change({ categoryId: id })} />),
          <Chip key="new" isWhite isGreen isStrong label="+ Nowa" onPress={() => change({ newCategory: newCategory === null ? "" : null, isCategoryTried: false })} />,
        ]}
      </ChipLine>
      {newCategory !== null && (
        <View>
          <Card style={styles.category}>
            <TextInput accessibilityLabel="Nazwa nowej kategorii" placeholder="np. Bankowość" placeholderTextColor="#75757c" maxLength={30} value={newCategory} onChangeText={(name) => change({ newCategory: name, isCategoryTried: false })} onSubmitEditing={addCategory} returnKeyType="done" style={styles.categoryInput} />
            <Press onPress={addCategory} style={styles.add}>
              <Txt variant="bodyStrong" color={colors.link}>
                Dodaj
              </Txt>
            </Press>
          </Card>
          {draft.isCategoryTried && newProblem !== "" && (
            <View style={styles.under}>
              <ErrorText>{newProblem === "Wpisz nazwę" ? "Wpisz nazwę kategorii." : `${newProblem}.`}</ErrorText>
            </View>
          )}
          <Txt variant="secondary" color={colors.secondary} style={[styles.under, styles.side]}>
            Nazwa nie jest szyfrowana. Nie wpisuj tu niczego poufnego.
          </Txt>
        </View>
      )}
      <Card>
        <Toggle inCard label="Logowanie dwuetapowe" detail="włączone na stronie serwisu" isOn={draft.tfa} onChange={(tfa) => change({ tfa })} />
      </Card>
      <TextArea label="Notatka" placeholder="Notatka, też szyfrowana" rows={2} {...SECRET_INPUT} autoCapitalize="sentences" value={draft.note} onChange={(note) => change({ note })} />
    </Form>
  );
}

type FreshProps = { draft: FreshDraft; change: (next: Partial<FreshDraft>) => void; close: () => void };
export const freshParts = (props: FreshProps): SheetParts => {
  const { entry } = props.draft;
  return { title: entry.password && entry.password !== "broken" ? "Zmień hasło" : "Ustaw hasło", subtitle: `Najpierw zmień je na stronie ${entry.url.trim() || entry.service.trim() || "serwisu"}, potem zapisz tutaj.`, isTall: "fit", body: <FreshForm {...props} /> };
};
function FreshForm({ draft, change, close }: FreshProps) {
  const { actions, copy, catchUp } = usePasswords();
  const save = async () => (await actions.savePassword(draft.entry, draft.password, close)) || catchUp();
  const draw = (generator: GeneratorOptions) => change({ generator, password: generatePassword(generator) });
  return (
    <Form problem="" label="Zapisz nowe hasło" onSave={() => void save()}>
      <Card style={styles.fresh}>
        <View style={styles.grow}>
          <Plain password={draft.password} />
        </View>
        <RoundIcon Icon={RefreshCw} label="Wylosuj inne" onPress={() => draw(draft.generator)} />
        <RoundIcon Icon={Copy} label="Kopiuj nowe hasło" onPress={() => void copy(draft.password, "hasło")} />
      </Card>
      <Strength password={draft.password} />
      <CardList>{generatorRows(draft.generator, draw)}</CardList>
    </Form>
  );
}

export const removeParts = (entry: Entry, onRemove: () => void): SheetParts => ({
  title: `Usunąć ${entry.service.trim() || "ten wpis"}?`,
  subtitle: "Trafi do Kosza razem z hasłem i notatką. Przywrócisz je przez 30 dni.",
  body: <Button isDanger label="Usuń hasło" onPress={onRemove} />,
});

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  row: { minHeight: 52, flexDirection: "row", alignItems: "center", paddingHorizontal: 16 },
  generator: { minHeight: 56, gap: 12 },
  strong: { fontFamily: fonts.medium },
  length: { paddingTop: 10, paddingHorizontal: 16, paddingBottom: 2 },
  lengthHead: { flexDirection: "row", justifyContent: "space-between" },
  category: { flexDirection: "row", alignItems: "center", paddingLeft: 18, paddingRight: 6 },
  categoryInput: { flex: 1, minWidth: 0, minHeight: 56, padding: 0, fontFamily: fonts.regular, fontSize: 17, color: colors.text, outlineWidth: 0 },
  add: { height: 44, paddingHorizontal: 12, justifyContent: "center" },
  under: { paddingTop: 6 },
  side: { paddingHorizontal: 4 },
  fresh: { flexDirection: "row", alignItems: "center", gap: 4, paddingVertical: 16, paddingLeft: 18, paddingRight: 8 },
});
