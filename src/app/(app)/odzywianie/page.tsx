import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { ModuleHeader } from "@/components/shell/module-header";
import { loadFood } from "@/features/food/load-food";
import { TodayView } from "@/features/food/today-view";
import { createClient } from "@/lib/supabase/server";

type Query = Promise<{ dodaj?: string | string[] }>;

async function Today({ searchParams }: { searchParams: Query }) {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  // `?dodaj=1` opens the "Dodaj posiłek" dialog right away (Ctrl K)
  const { dodaj: add } = await searchParams;
  return <TodayView data={await loadFood(supabase, user.id)} openAdd={add === "1"} />;
}

export default function FoodPage({ searchParams }: { searchParams: Query }) {
  return (
    <Suspense fallback={<ModuleHeader title="Dziś" webParent="Odżywianie" webParentHref="/odzywianie" />}>
      <Today searchParams={searchParams} />
    </Suspense>
  );
}
