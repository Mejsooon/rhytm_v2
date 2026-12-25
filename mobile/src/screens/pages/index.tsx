import Plus from "lucide-react-native/icons/plus";
import { useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet } from "react-native";

import type { PhonePage } from "@/features/phone/contract";
import { isUnlimited, LIMIT_INFO } from "@/features/plan/limits";

import { run } from "~/auth/session";
import { Button } from "~/components/button";
import { Card, CardList, Row } from "~/components/card";
import { Place } from "~/components/place";
import { BackPill, RoundButtons } from "~/components/round-buttons";
import { SearchField } from "~/components/search-field";
import { SectionHead } from "~/components/section-head";
import { Txt } from "~/components/text";
import { useScreen } from "~/data/screens";
import { useSend } from "~/data/use-send";
import { Failed } from "~/screens/habits/provider";
import { colors, fonts } from "~/theme";

import { Go } from "./look";
import { foundPages, nameOf, NEW_PAGE, pageNote } from "./model";
import { IconTile } from "./page-icon";

export function PagesScreen() {
  const router = useRouter();
  const { data, hasFailed, refresh } = useScreen("pages");
  const { submit } = useSend(refresh, "Nie wiadomo, czy strona powstała. Sprawdź na liście stron.");
  const [query, setQuery] = useState("");
  const open = (page: string) => router.push({ pathname: "/moduly/strony/[page]", params: { page } });
  const add = () => void submit(() => run("createBlankPage"), ({ id }) => open(id), { once: true });

  const isSearch = query.trim() !== "";
  const pages = data ? foundPages(data.pages, query) : [];
  const favorites = isSearch ? [] : pages.filter(({ favorite }) => favorite);
  const others = isSearch ? pages : pages.filter(({ favorite }) => !favorite);
  const list = (part: PhonePage[]) => (
    <CardList inset={66}>
      {part.map((page) => (
        <Row key={page.id} title={nameOf(page)} detail={pageNote(page)} leading={<IconTile icon={page.icon} color={page.color} files={data!.files} />} trailing={<Go />} style={styles.row} onPress={() => open(page.id)} />
      ))}
    </CardList>
  );

  return (
    <Place title="Strony" left={<BackPill label="Moduły" accessibilityLabel="Wróć do modułów" onPress={() => router.dismissTo("/moduly")} />} right={data && <RoundButtons actions={[{ Icon: Plus, label: NEW_PAGE, onPress: add }]} />}>
      {!data ? (
        hasFailed ? (
          <Failed what="stron" onRetry={() => void refresh()} />
        ) : (
          <Txt color={colors.secondary}>Wczytuję strony.</Txt>
        )
      ) : data.pages.length === 0 ? (
        <Card style={styles.empty}>
          <Txt style={styles.emptyTitle}>Zapisz to, co nie pasuje nigdzie indziej</Txt>
          <Txt color={colors.secondary} style={styles.emptyText}>
            Na stronie zmieścisz tekst, zadania i bazę danych, na przykład filmy do obejrzenia.
          </Txt>
          <Button label={NEW_PAGE} onPress={add} />
        </Card>
      ) : (
        <>
          <SearchField label="Szukaj w stronach" placeholder="Szukaj w stronach" value={query} onChange={setQuery} />
          {favorites.length > 0 && (
            <>
              <SectionHead isSmall title="Ulubione" />
              {list(favorites)}
            </>
          )}
          {others.length > 0 && (
            <>
              {isSearch || favorites.length > 0 ? <SectionHead isSmall title={isSearch ? "Znalezione" : "Pozostałe"} /> : <Txt style={styles.gap}> </Txt>}
              {list(others)}
            </>
          )}
          {isSearch && pages.length === 0 && (
            <Txt color={colors.secondary} style={styles.none}>
              Nic nie pasuje.
            </Txt>
          )}
          {!isUnlimited(data.plan ?? undefined) && data.plan !== null && (
            <Txt variant="secondary" color={colors.secondary} style={styles.limit}>
              {`${data.databases} z ${LIMIT_INFO.pages.limit} baz danych w planie Free. Zwykłych stron możesz mieć dowolnie dużo.`}
            </Txt>
          )}
        </>
      )}
    </Place>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 64 },
  empty: { borderRadius: 28, padding: 20, gap: 14 },
  emptyTitle: { fontFamily: fonts.bold, fontSize: 22, lineHeight: 28, letterSpacing: -0.4 },
  emptyText: { marginTop: -6 },
  gap: { height: 14 },
  none: { paddingTop: 16, paddingHorizontal: 4 },
  limit: { paddingTop: 16, paddingHorizontal: 16 },
});
