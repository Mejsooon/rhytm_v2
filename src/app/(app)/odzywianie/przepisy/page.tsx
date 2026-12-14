import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { ModuleHeader } from "@/components/shell/module-header";
import { loadFood } from "@/features/food/load-food";
import { RecipesView } from "@/features/food/recipes-view";
import { createClient } from "@/lib/supabase/server";

type Parametry = Promise<{ przepis?: string | string[]; nowy?: string | string[] }>;

// Dane zależą od ciasteczek → connection + Suspense (jak /nauka/kursy)
async function Przepisy({ searchParams }: { searchParams: Parametry }) {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  // ?przepis=<id>: panel przepisu (np. z Ctrl K); ?nowy=1: okno nowego przepisu
  const { przepis, nowy } = await searchParams;
  return <RecipesView data={await loadFood(supabase, user.id)} openRecipe={typeof przepis === "string" ? przepis : null} openNew={nowy === "1"} />;
}

export default function PrzepisyPage({ searchParams }: { searchParams: Parametry }) {
  return (
    <Suspense fallback={<ModuleHeader title="Przepisy" webParent="Odżywianie" webParentHref="/odzywianie" />}>
      <Przepisy searchParams={searchParams} />
    </Suspense>
  );
}
