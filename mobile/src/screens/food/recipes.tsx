import ArrowUpDown from "lucide-react-native/icons/arrow-up-down";
import Heart from "lucide-react-native/icons/heart";
import Plus from "lucide-react-native/icons/plus";
import { useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { MEALS } from "@/features/food/model";

import { Button } from "~/components/button";
import { CardList } from "~/components/card";
import { Chip, ChipLine, RadioMark } from "~/components/choices";
import { Press } from "~/components/press";
import { SearchField } from "~/components/search-field";
import { Sheet } from "~/components/sheet";
import { Txt } from "~/components/text";
import { Empty } from "~/screens/learn/look";
import { colors, fonts } from "~/theme";

import { FoodPage, MealTile } from "./look";
import { useFood } from "./provider";
import { type RecipeFilter, type RecipeRow, recipeRows, type RecipeSort, recipesLead, SORTS } from "./recipe-model";

const FILTERS: { value: RecipeFilter; label: string }[] = [{ value: "all", label: "Wszystkie" }, { value: "favorite", label: "Ulubione" }, ...MEALS.map(({ key, label }) => ({ value: key, label }))];

export function RecipesScreen() {
  const { data, index, openRecipe } = useFood();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<RecipeFilter>("all");
  const [sort, setSort] = useState<RecipeSort>("cooked");
  // Chosen in the open sheet, used after "Gotowe"
  const [draft, setDraft] = useState<RecipeSort>(sort);
  const [isSorting, setSorting] = useState(false);
  const hasRecipes = data.recipes.length > 0;
  const rows = recipeRows({ data, index }, { query, filter, sort });
  const sortText = SORTS.find(({ value }) => value === sort)!.label;
  return (
    <FoodPage title="Przepisy" lead={recipesLead(data)} add={{ Icon: Plus, label: "Nowy przepis", onPress: () => openRecipe(null) }}>
      {hasRecipes && (
        <>
          <SearchField label="Szukaj przepisu lub składnika" placeholder="Szukaj przepisu lub składnika" value={query} onChange={setQuery} style={styles.search} />
          <ChipLine label="Które przepisy">
            {FILTERS.map(({ value, label }) => (
              <Chip key={value} role="radio" isWhite label={label} isOn={value === filter} onPress={() => setFilter(value)} />
            ))}
          </ChipLine>
          <Press
            accessibilityLabel={`Kolejność: ${sortText}. Zmień`}
            onPress={() => {
              setDraft(sort);
              setSorting(true);
            }}
            containerStyle={styles.sortPlace}
            style={styles.sort}
          >
            <ArrowUpDown size={16} color={colors.link} />
            <Txt color={colors.link} style={styles.medium}>
              {sortText}
            </Txt>
          </Press>
        </>
      )}
      {rows.length > 0 ? (
        <CardList inset={66}>
          {rows.map((row) => (
            <Row key={row.id} row={row} onOpen={() => router.push({ pathname: "/moduly/odzywianie/przepis/[id]", params: { id: row.id } })} />
          ))}
        </CardList>
      ) : (
        <Empty>{hasRecipes ? "Nic nie pasuje. Szukamy w nazwach i składnikach." : "Dodaj pierwszy przepis plusem na górze."}</Empty>
      )}
      <Sheet open={isSorting} onClose={() => setSorting(false)} title="Sortuj przepisy">
        <CardList inset={16}>
          {SORTS.map(({ value, label }) => (
            <Press key={value} accessibilityRole="radio" accessibilityState={{ checked: value === draft }} onPress={() => setDraft(value)} style={styles.option}>
              <Txt variant="bodyStrong" style={styles.grow}>
                {label}
              </Txt>
              <RadioMark isOn={value === draft} />
            </Press>
          ))}
        </CardList>
        <Button
          label="Gotowe"
          onPress={() => {
            setSort(draft);
            setSorting(false);
          }}
        />
      </Sheet>
    </FoodPage>
  );
}

const Row = ({ row: { name, meal, detail, value, isFavorite }, onOpen }: { row: RecipeRow; onOpen: () => void }) => (
  <Press accessibilityLabel={[name, value, detail, isFavorite && "ulubiony"].filter(Boolean).join(", ")} onPress={onOpen} style={styles.row}>
    <MealTile meal={meal} />
    <View style={styles.grow}>
      <Txt style={styles.medium}>{name}</Txt>
      <View style={styles.detail}>
        <Txt variant="secondary" color={colors.secondary}>
          {detail}
        </Txt>
        {isFavorite && <Heart size={13} color={colors.danger} fill={colors.danger} />}
      </View>
    </View>
    <Txt color={colors.secondary} style={styles.value}>
      {value}
    </Txt>
  </Press>
);

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  medium: { fontFamily: fonts.medium },
  search: { marginBottom: 12 },
  sortPlace: { alignSelf: "flex-start", marginTop: 6 },
  sort: { height: 44, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 4 },
  option: { minHeight: 60, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 9 },
  row: { minHeight: 68, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 9 },
  detail: { flexDirection: "row", alignItems: "center", gap: 5 },
  value: { fontSize: 15, fontVariant: ["tabular-nums"] },
});
