import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { ModuleHeader } from "@/components/shell/module-header";
import { HabitsView } from "@/features/habits/habits-view";
import { loadHabitsPage } from "@/features/habits/load-habits";
import { createClient } from "@/lib/supabase/server";

type Query = Promise<{ tab?: string; nowy?: string }>;

async function Habits({ searchParams }: { searchParams: Query }) {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const data = await loadHabitsPage(supabase, user.id);
  const query = await searchParams;
  // `?tab=sen` selects the sleep tab; `?nowy=nawyk|czytanie|sen` opens a dialog right away
  const initialTab = query.tab === "sen" ? "sen" : null;
  const openOnLoad =
    query.nowy === "nawyk" || query.nowy === "czytanie" || query.nowy === "sen"
      ? query.nowy
      : null;

  return <HabitsView data={data} initialTab={initialTab} openOnLoad={openOnLoad} />;
}

export default function HabitsPage({
  searchParams,
}: {
  searchParams: Query;
}) {
  return (
    <Suspense fallback={<ModuleHeader title="Nawyki i sen" />}>
      <Habits searchParams={searchParams} />
    </Suspense>
  );
}
