import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { loadSidebar } from "@/components/shell/load-sidebar";
import { ModuleHeader } from "@/components/shell/module-header";
import { MMore } from "@/features/modules/mobile/m-more";
import { loadPages } from "@/features/pages/load-pages";
import { loadPlan } from "@/features/plan/load-plan";
import { createClient } from "@/lib/supabase/server";

// Zakładka „Więcej” (MNMore): konto, moduły i aplikacja. Dane zależą od ciasteczek → connection + Suspense.
async function Wiecej() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const [profil, plan, strony, pasek] = await Promise.all([
    supabase.from("profiles").select("display_name").eq("user_id", user.id).maybeSingle(),
    loadPlan(supabase, user.id),
    // loadPages w cache() — ta sama lista co w pasku bocznym
    loadPages(),
    // Liczniki Haseł i Subskrypcji to dodatek: błąd = wiersze bez liczby
    loadSidebar(supabase, user.id).catch(() => ({ counts: {}, pinned: [] })),
  ]);
  const email = user.email ?? "";
  const displayName = profil.data?.display_name?.trim() || email.split("@")[0] || "Konto";

  return <MMore user={{ displayName, email }} plan={plan} pages={strony} counts={pasek.counts} />;
}

export default function WiecejPage() {
  return (
    <Suspense fallback={<ModuleHeader title="Więcej" />}>
      <Wiecej />
    </Suspense>
  );
}
