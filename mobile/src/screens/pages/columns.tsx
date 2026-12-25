import Plus from "lucide-react-native/icons/plus";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";

import { typeLabel } from "@/features/pages/page-model";

import { Place } from "~/components/place";
import { BackPill, RoundButtons } from "~/components/round-buttons";
import { useScreen } from "~/data/screens";

import { columnSheet } from "./column-sheet";
import { Group, NavRow } from "./look";
import { nameOf } from "./model";
import { useDatabase, usePages } from "./provider";

export function ColumnsScreen() {
  const router = useRouter();
  const { page, database } = useLocalSearchParams<{ page: string; database: string }>();
  const { open } = usePages();
  const { data } = useScreen("page", page);
  const store = useDatabase(database);
  // Opened on its own, for example after a restart: the database comes with its page
  if (!store) return <Redirect href={{ pathname: "/moduly/strony/[page]", params: { page } }} />;
  const label = data ? nameOf(data.page) : "Strona";
  return (
    <Place
      title="Kolumny"
      left={<BackPill label={label} accessibilityLabel={`Wróć: ${label}`} onPress={() => (router.canGoBack() ? router.back() : router.dismissTo({ pathname: "/moduly/strony/[page]", params: { page } }))} />}
      right={<RoundButtons actions={[{ Icon: Plus, label: "Nowa kolumna", onPress: () => open(columnSheet(database, null)) }]} />}
    >
      <Group note="Kolejność taka jak w tabeli. Zmienisz ją po dotknięciu kolumny.">
        {store.fields.map((field) => (
          <NavRow key={field.id} label={field.name} value={`${typeLabel(field.type)}${store.settings.hidden_field_ids.includes(field.id) ? ", ukryta" : field.isTitle ? ", główna" : ""}`} onPress={() => open(columnSheet(database, field))} />
        ))}
      </Group>
    </Place>
  );
}
