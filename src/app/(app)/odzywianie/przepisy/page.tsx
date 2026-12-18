import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { ModuleHeader } from "@/components/shell/module-header";
import { loadFood } from "@/features/food/load-food";
import { RecipesView } from "@/features/food/recipes-view";
import { createClient } from "@/lib/supabase/server";

type Query = Promise<{ przepis?: string | string[]; nowy?: string | string[] }>;

async function Recipes({ searchParams }: { searchParams: Query }) {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  // `?przepis=<id>` opens the recipe panel (for example from Ctrl K), `?nowy=1` the new recipe dialog
  const { przepis: recipe, nowy: openNew } = await searchParams;
  return <RecipesView data={await loadFood(supabase, user.id)} openRecipe={typeof recipe === "string" ? recipe : null} openNew={openNew === "1"} />;
}

export default function RecipesPage({ searchParams }: { searchParams: Query }) {
  return (
    <Suspense fallback={<ModuleHeader title="Przepisy" webParent="Odżywianie" webParentHref="/odzywianie" />}>
      <Recipes searchParams={searchParams} />
    </Suspense>
  );
}
