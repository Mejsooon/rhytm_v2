import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { resumeStep } from "@/features/onboarding/model";
import { createClient } from "@/lib/supabase/server";

async function GoToSavedStep(): Promise<never> {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const { data: profile } = await supabase
    .from("profiles")
    .select("onboarding_step, goals")
    .eq("user_id", user.id)
    .maybeSingle();

  redirect(`/onboarding/${resumeStep(profile?.onboarding_step ?? 1, profile?.goals ?? null)}`);
}

export default function OnboardingPage() {
  return (
    <Suspense fallback={null}>
      <GoToSavedStep />
    </Suspense>
  );
}
