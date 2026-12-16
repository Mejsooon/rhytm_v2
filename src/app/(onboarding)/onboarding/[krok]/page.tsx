import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { todayIso } from "@/components/controls/calendar-math";
import { minutesNow } from "@/features/calendar/load-calendar";
import { addDays } from "@/features/calendar/view-range";
import { loadDraft } from "@/features/onboarding/load-draft";
import { EVENING, resumeStep, type Step } from "@/features/onboarding/model";
import { OnboardingWizard } from "@/features/onboarding/wizard";
import { createClient } from "@/lib/supabase/server";
import { safeTimezone } from "@/lib/time/timezones";

async function Krok({ params }: { params: Promise<{ krok: string }> }) {
  // Dane zależą od ciasteczek (cacheComponents) — czekamy na żądanie
  await connection();
  const { krok } = await params;
  // Adresy dawnych kroków 4 i 5 prowadzą do miejsca, w którym konto skończyło
  if (/^[4-5]$/.test(krok)) redirect("/onboarding");
  const step = /^[1-3]$/.test(krok) ? (Number(krok) as Step) : null;
  if (step === null) notFound();

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const { data: profil } = await supabase.from("profiles").select("*").eq("user_id", user.id).maybeSingle();
  if (!profil) redirect("/onboarding");

  // Konto po onboardingu nie wraca do kreatora (zapis kroków zmieniłby mu cele i bloki)
  if (profil.onboarded_at) redirect("/dzis");

  // Nie wolno przeskoczyć kroków, których użytkownik jeszcze nie zapisał
  const postep = resumeStep(profil.onboarding_step);
  if (step > postep) redirect(`/onboarding/${postep}`);

  const strefa = safeTimezone(profil.timezone);
  const dzis = todayIso(strefa);
  const nowMin = minutesNow(strefa);
  const dzien = nowMin >= EVENING ? addDays(dzis, 1) : dzis;
  const { data: bloki } = await supabase
    .from("blocks")
    .select("id, title, start_local, duration_min, categories(name)")
    .eq("user_id", user.id)
    .gte("start_local", `${dzien}T00:00:00`)
    .lte("start_local", `${dzien}T23:59:59`)
    .order("start_local");

  return (
    <OnboardingWizard
      step={step}
      reached={postep}
      today={dzis}
      nowMin={nowMin}
      free={profil.plan !== "pro"}
      initialDraft={loadDraft(profil, bloki ?? [])}
    />
  );
}

export default function KrokPage({ params }: { params: Promise<{ krok: string }> }) {
  return (
    <Suspense fallback={null}>
      <Krok params={params} />
    </Suspense>
  );
}
