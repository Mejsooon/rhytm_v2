import Heart from "lucide-react-native/icons/heart";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import type { Recipe } from "@/features/food/model";

import { Button } from "~/components/button";
import { Card, CardList } from "~/components/card";
import { CheckMark } from "~/components/choices";
import { ModulePage } from "~/components/module-page";
import { Press } from "~/components/press";
import { SectionHead } from "~/components/section-head";
import { Txt } from "~/components/text";
import { Empty } from "~/screens/learn/look";
import { StepRow } from "~/screens/settings/rows";
import { colors, fonts } from "~/theme";

import { Thirds } from "./look";
import { kcal } from "./model";
import { useFood } from "./provider";
import { MAX_SERVINGS, recipeView } from "./recipe-model";

const RECIPES = { label: "Przepisy", path: "/moduly/odzywianie/przepisy" } as const;

export function RecipeScreen() {
  const { data, hasFailed, openRecipe } = useFood();
  const { id } = useLocalSearchParams<{ id: string }>();
  const recipe = data.recipes.find((one) => one.id === id);
  if (!recipe)
    return (
      <ModulePage title="Przepis" back={RECIPES}>
        <Empty>{hasFailed ? "Nie udało się wczytać przepisu. Sprawdź internet." : "Tego przepisu już nie ma."}</Empty>
      </ModulePage>
    );
  return <Page key={id} recipe={recipe} onEdit={() => openRecipe(recipe)} />;
}

function Page({ recipe, onEdit }: { recipe: Recipe; onEdit: () => void }) {
  const { data, index, setFavorite, openServings } = useFood();
  const [servings, setServings] = useState(1);
  // Only for cooking now, so it is not saved
  const [ready, setReady] = useState<string[]>([]);
  const { id, name, favorite, steps } = recipe;
  const view = recipeView(recipe, { data, index }, servings);
  return (
    <ModulePage title={name} lead={view.lead} back={RECIPES} onEdit={onEdit}>
      <Card style={styles.value}>
        <View style={styles.top}>
          <View style={styles.grow} accessible accessibilityLiveRegion="polite">
            <Txt color={colors.secondary} style={styles.servings}>
              {view.servings}
            </Txt>
            <Txt style={styles.energy}>{kcal(view.value.kcal)}</Txt>
          </View>
          <Press accessibilityLabel={favorite ? "Usuń z ulubionych" : "Dodaj do ulubionych"} accessibilityState={{ selected: favorite }} onPress={() => setFavorite(id, !favorite)} style={styles.heart}>
            <Heart size={20} color={favorite ? colors.danger : colors.text} fill={favorite ? colors.danger : "none"} />
          </Press>
        </View>
        <Thirds value={view.value} style={styles.thirds} />
      </Card>
      <CardList>
        <StepRow title="Porcje" value={view.servings} canLess={servings > 1} canMore={servings < MAX_SERVINGS} onLess={() => setServings(servings - 1)} onMore={() => setServings(servings + 1)} />
      </CardList>
      <Button label="Dodaj do posiłków" containerStyle={styles.add} onPress={() => openServings(recipe, servings)} />
      <SectionHead title="Składniki" note={view.count} />
      <CardList inset={58}>
        {view.ingredients.map(({ id: productId, name: product, amount, kcal: energy }) => {
          const isReady = ready.includes(productId);
          return (
            <Press key={productId} accessibilityRole="checkbox" accessibilityLabel={`${product}, ${amount}`} accessibilityState={{ checked: isReady }} onPress={() => setReady(isReady ? ready.filter((one) => one !== productId) : [...ready, productId])} style={styles.row}>
              <CheckMark isOn={isReady} size={28} />
              <View style={styles.grow}>
                <Txt color={isReady ? colors.secondary : colors.text}>{product}</Txt>
                <Txt variant="secondary" color={colors.secondary}>
                  {amount}
                </Txt>
              </View>
              <Txt variant="secondary" color={colors.secondary} style={styles.number}>
                {energy}
              </Txt>
            </Press>
          );
        })}
      </CardList>
      {steps.length > 0 && (
        <>
          <SectionHead title="Przygotowanie" />
          <CardList inset={58}>
            {steps.map((step, i) => (
              <View key={i} style={styles.step}>
                <View style={styles.count}>
                  <Txt style={styles.countText}>{i + 1}</Txt>
                </View>
                <Txt style={styles.stepText}>{step}</Txt>
              </View>
            ))}
          </CardList>
        </>
      )}
    </ModulePage>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  value: { borderRadius: 28, padding: 16, marginBottom: 12 },
  top: { flexDirection: "row", alignItems: "flex-start" },
  servings: { fontSize: 15, lineHeight: 20 },
  energy: { fontFamily: fonts.bold, fontSize: 34, lineHeight: 40, letterSpacing: -1.02, fontVariant: ["tabular-nums"] },
  heart: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.close, alignItems: "center", justifyContent: "center" },
  thirds: { paddingTop: 12, paddingBottom: 4 },
  add: { marginTop: 12 },
  row: { minHeight: 58, flexDirection: "row", alignItems: "center", gap: 15, paddingLeft: 15, paddingRight: 16, paddingVertical: 8 },
  number: { fontVariant: ["tabular-nums"] },
  step: { flexDirection: "row", alignItems: "flex-start", gap: 14, paddingHorizontal: 16, paddingVertical: 14 },
  count: { width: 28, height: 28, borderRadius: 14, backgroundColor: "#efefee", alignItems: "center", justifyContent: "center" },
  countText: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 18, fontVariant: ["tabular-nums"] },
  stepText: { flex: 1, minWidth: 0, lineHeight: 24, paddingTop: 2 },
});
