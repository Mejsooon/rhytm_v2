import type { Metadata } from "next";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { Suspense } from "react";

import { LinkExpired } from "@/features/auth/link-expired";
import { NewPasswordForm } from "@/features/auth/new-password-form";
import { RECOVERY_COOKIE, znacznikResetuPasuje } from "@/lib/auth/recovery";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Nowe hasło — rhytm" };

// Formularz tylko z sesją i podpisanym ciasteczkiem rhytm_recovery (ustawia je link z maila w /auth/confirm;
// HMAC, ten sam użytkownik, najwyżej 15 minut). Bez nich (link wygasł, wejście z palca, zwykła zalogowana sesja,
// podrobione ciasteczko) pokazujemy „Link wygasł”.
async function Ekran() {
  // Odczyt sesji Supabase używa Date.now() — czekamy na żądanie, żeby Next nie traktował go jako prerenderu
  await connection();
  const znacznik = (await cookies()).get(RECOVERY_COOKIE)?.value;
  const supabase = await createClient();
  const {
    data: { user },
  } = znacznik ? await supabase.auth.getUser() : { data: { user: null } };
  const zResetu = user != null && znacznikResetuPasuje(znacznik, user.id);

  return zResetu ? <NewPasswordForm email={user.email ?? ""} /> : <LinkExpired type="recovery" />;
}

export default function NoweHasloPage() {
  return (
    <Suspense fallback={null}>
      <Ekran />
    </Suspense>
  );
}
