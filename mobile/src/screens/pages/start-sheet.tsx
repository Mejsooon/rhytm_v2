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

type Props = { pageId: string; refresh: () => Promise<void> };
export const startSheet = (props: Props): PagesSheet => ({ title: "Nowa baza danych", subtitle: "Od czego zacząć?", body: <StartOptions {...props} /> });
const csvStartSheet = (props: Props): PagesSheet => ({ title: "Import z CSV", subtitle: "Z pliku powstanie nowa baza danych.", isTall: "fit", body: <CsvStart {...props} /> });

const COLUMNS: Record<PageTemplateKey, string> = {
  sites: "nazwa, adres, kategoria, ocena, koszt",
  plugins: "nazwa, repozytorium, status, data",
  films: "tytuł, status, sezon, odcinek, platforma",
  shop: "rzecz, sklep, kwota, kupione",
  people: "osoba, link, firma, ostatni kontakt",
  ideas: "pomysł, status, ocena, notatka",
};

// Makes a database at the end of the page. `start`: with these columns and rows.
function useNewDatabase({ pageId, refresh }: Props) {
  const { close } = usePages();
  const toast = useToast();
  const { submit } = useSend(refresh, "Nie wiadomo, czy baza powstała. Sprawdź na tej stronie.", useLimit());
  return (start?: DatabaseStart) => {
    const id = crypto.randomUUID();
    const view = newView("table");
    let isMade = false;
    return submit(
      async () => {
        // "Ponów" only fills what is there already
        if (!isMade) {
          const made = await run("createDatabase", { id, pageId, rowId: null, fieldId: crypto.randomUUID(), settings: { version: 2, views: [view], active_view_id: view.id, column_widths: {} } });
          if (!isSaved(made)) return made;
          isMade = true;
          close();
        }
        return start ? run("fillDatabase", id, fillInput(start)) : run("setDatabase", id, { fresh: false });
      },
      () => start && toast(start.toast),
      { once: true },
    );
  };
}

function StartOptions(props: Props) {
  const { open } = usePages();
  const add = useNewDatabase(props);
  return (
    <>
      <CardList>
        <NavRow key="empty" label="Pusta baza danych" onPress={() => void add()} />
        <NavRow key="csv" label="Import z CSV" onPress={() => open(csvStartSheet(props))} />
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
            onPress={() => void add(startFromTemplate(key, (fields) => ["table", fields.some(isPill) ? "board" : "list"]))}
          />
        ))}
      </CardList>
    </>
  );
}

function CsvStart(props: Props) {
  const add = useNewDatabase(props);
  return (
    <Form problem="Wybierz plik" label="" onSave={() => {}}>
      <CsvPicker onFile={(file) => void add(startFromCsv(file, "table"))} />
    </Form>
  );
}

const styles = StyleSheet.create({ row: { minHeight: 64 } });
