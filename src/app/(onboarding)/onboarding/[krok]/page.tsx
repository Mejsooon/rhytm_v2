import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { minutesNow } from "@/features/calendar/load-calendar";
import { loadOnboarding } from "@/features/onboarding/load-onboarding";
import type { Step } from "@/features/onboarding/model";
import { HealthProvider } from "@/features/health/health-gate";
import { OnboardingWizard } from "@/features/onboarding/wizard";
import { createClient } from "@/lib/supabase/server";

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
  const { hasHealth, reached, timeZone, today, savedDay, isFree, draft } = await loadOnboarding(supabase, profile);
  if (step > reached) redirect(`/onboarding/${reached}`);

  return (
    <HealthProvider value={hasHealth}>
      <OnboardingWizard
        step={step}
        reached={reached}
        today={today}
        nowMin={minutesNow(timeZone)}
        savedDay={savedDay}
        free={isFree}
        initialDraft={draft}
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
