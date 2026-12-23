import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { todayIso } from "@/components/controls/calendar-math";
import { minutesNow } from "@/features/calendar/load-calendar";
import { loadDraft } from "@/features/onboarding/load-draft";
import { isUnlimited } from "@/features/plan/limits";
import { HEALTH_GOALS, resumeStep, type Step } from "@/features/onboarding/model";
import { HealthProvider } from "@/features/health/health-gate";
import { OnboardingWizard } from "@/features/onboarding/wizard";
import { createClient } from "@/lib/supabase/server";
import { safeTimezone } from "@/lib/time/timezones";

async function StepContent({ params }: { params: Promise<{ krok: string }> }) {
  await connection();
  const { krok: stepParam } = await params;
  // Addresses of the former steps 4 and 5 lead to where the account stopped
  if (/^[4-5]$/.test(stepParam)) redirect("/onboarding");
  const step = /^[1-3]$/.test(stepParam) ? (Number(stepParam) as Step) : null;
  if (step === null) notFound();

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const { data: profile } = await supabase.from("profiles").select("*").eq("user_id", user.id).maybeSingle();
  if (!profile) redirect("/onboarding");

  // An onboarded account does not return to the wizard (saving steps would change its goals and blocks)
  if (profile.onboarded_at) redirect("/dzis");
  // A Server Action redirect skips the proxy
  if (profile.age_confirmed_at === null) redirect("/zanim-zaczniesz");
  const health = profile.health_consent !== false;
  const goals = (profile.goals ?? []).filter((g) => health || !(HEALTH_GOALS as string[]).includes(g));

  // Steps the user has not saved yet cannot be skipped
  const reached = resumeStep(profile.onboarding_step, goals);
  if (step > reached) redirect(`/onboarding/${reached}`);

  const timeZone = safeTimezone(profile.timezone);
  const today = todayIso(timeZone);
  // The day of step 2 comes from the saved blocks, not from the time of the refresh: a plan made at 19:30 does not
  // disappear after 20:00
  const { data: blocks } = await supabase
    .from("blocks")
    .select("id, title, start_local, duration_min, categories(name)")
    .eq("user_id", user.id)
    .gte("start_local", `${today}T00:00:00`)
    .order("start_local");

  return (
    <HealthProvider value={health}>
      <OnboardingWizard
        step={step}
        reached={reached}
        today={today}
        nowMin={minutesNow(timeZone)}
        savedDay={blocks?.[0]?.start_local.slice(0, 10) ?? null}
        free={!isUnlimited(profile.plan)}
        initialDraft={loadDraft({ ...profile, goals }, blocks ?? [])}
      />
    </HealthProvider>
  );
}

export default function OnboardingStepPage({ params }: { params: Promise<{ krok: string }> }) {
  return (
    <Suspense fallback={null}>
      <StepContent params={params} />
    </Suspense>
  );
}
