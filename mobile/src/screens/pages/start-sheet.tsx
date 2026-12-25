import { StyleSheet } from "react-native";

import { fillInput, type DatabaseStart } from "@/features/pages/database-engine";
import { startFromCsv, startFromTemplate, TEMPLATE_EMOJI } from "@/features/pages/database-start";
import { newView } from "@/features/pages/page-model";
import { PAGE_TEMPLATE_KEYS, type PageTemplateKey, TEMPLATES } from "@/features/pages/templates";

import { run } from "~/auth/session";
import { CardList, Row } from "~/components/card";
import { useToast } from "~/components/toast";
import { isSaved, useSend } from "~/data/use-send";
import { Form } from "~/screens/learn/look";

import { isPill } from "./cell";
import { CsvPicker } from "./import-sheet";
import { Go, GroupTitle, NavRow } from "./look";
import { useLimit } from "./page-sheets";
import { IconTile } from "./page-icon";
import { type PagesSheet, usePages } from "./provider";

type Props = { add: (start?: DatabaseStart) => void };
export const startSheet = (add: Props["add"]): PagesSheet => ({ title: "Nowa baza danych", subtitle: "Od czego zacząć?", body: <StartOptions add={add} /> });
const csvStartSheet = (add: Props["add"]): PagesSheet => ({ title: "Import z CSV", subtitle: "Z pliku powstanie nowa baza danych.", isTall: "fit", body: <CsvStart add={add} /> });

const COLUMNS: Record<PageTemplateKey, string> = {
  sites: "nazwa, adres, kategoria, ocena, koszt",
  plugins: "nazwa, repozytorium, status, data",
  films: "tytuł, status, sezon, odcinek, platforma",
  shop: "rzecz, sklep, kwota, kupione",
  people: "osoba, link, firma, ostatni kontakt",
  ideas: "pomysł, status, ocena, notatka",
};

// Makes a database at the end of the page. `start`: with these columns and rows. It lives on the screen, so that opening
// the sheet again does not make a second one while the first is on its way.
// `onMade`: when it stands somewhere else than at the end.
export function useNewDatabase({ pageId, refresh, onMade }: { pageId: string; refresh: () => Promise<void>; onMade?: (id: string) => void }): Props["add"] {
  const { close } = usePages();
  const toast = useToast();
  const onLimit = useLimit();
  const { submit } = useSend(refresh, "Nie wiadomo, czy baza powstała. Sprawdź na tej stronie.", (result) => {
    if (!onLimit(result)) return false;
    toast("");
    return true;
  });
  return (start) => {
    const id = crypto.randomUUID();
    const view = newView("table");
    let isMade = false;
    close();
    toast("Dodaję bazę danych.");
    void submit(
      async () => {
        // "Ponów" only fills what is there already
        if (!isMade) {
          const made = await run("createDatabase", { id, pageId, rowId: null, fieldId: crypto.randomUUID(), settings: { version: 2, views: [view], active_view_id: view.id, column_widths: {} } });
          if (!isSaved(made)) return made;
          isMade = true;
        }
        return start ? run("fillDatabase", id, fillInput(start)) : run("setDatabase", id, { fresh: false });
      },
      () => {
        onMade?.(id);
        toast(start ? start.toast : "Dodano bazę danych");
      },
      { once: true },
    );
  };
}

function StartOptions({ add }: Props) {
  const { open } = usePages();
  return (
    <>
      <CardList>
        <NavRow key="empty" label="Pusta baza danych" onPress={() => add()} />
        <NavRow key="csv" label="Import z CSV" onPress={() => open(csvStartSheet(add))} />
      </CardList>
      <GroupTitle>Szablony</GroupTitle>
      <CardList inset={66}>
        {PAGE_TEMPLATE_KEYS.map((key) => (
          <Row
            key={key}
            accessibilityLabel={`${TEMPLATES[key].name}, ${COLUMNS[key]}`}
            title={TEMPLATES[key].name}
            detail={COLUMNS[key]}
            leading={<IconTile icon={`emoji:${TEMPLATE_EMOJI[key]}`} files={{}} />}
            trailing={<Go />}
            style={styles.row}
            onPress={() => add(startFromTemplate(key, (fields) => ["table", fields.some(isPill) ? "board" : "list"]))}
          />
        ))}
      </CardList>
    </>
  );
}

function CsvStart({ add }: Props) {
  return (
    <Form problem="Wybierz plik" label="" onSave={() => {}}>
      <CsvPicker onFile={(file) => add(startFromCsv(file, "table"))} />
    </Form>
  );
}

const styles = StyleSheet.create({ row: { minHeight: 64 } });
