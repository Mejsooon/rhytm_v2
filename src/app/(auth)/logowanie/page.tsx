import type { Metadata } from "next";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { Suspense } from "react";

import { Alert } from "@/components/auth/parts";
import { LoginForm } from "@/features/auth/login-form";
import { ATTEMPTS_COOKIE, lockSeconds, readAttempts } from "@/lib/auth/login-attempts";

export const metadata: Metadata = { title: "Logowanie — rhytm" };

// searchParams i ciasteczko prób to dane żądania — czytamy je w osobnym komponencie pod Suspense.
// Fallback to null, a nie drugi formularz: inaczej w HTML są dwie kopie formularza (duplikat pól i przycisków).
async function Formularz({ searchParams }: { searchParams: PageProps<"/logowanie">["searchParams"] }) {
  // Blokada liczy się z bieżącego czasu
  await connection();
  const { blad, konto } = await searchParams;
  const proby = readAttempts((await cookies()).get(ATTEMPTS_COOKIE)?.value);
  return (
    <div className="flex flex-col gap-4">
      {/* Po „Usuń konto” (Ustawienia → Konto) */}
      {konto === "usuniete" && (
        <Alert>Konto oznaczone do usunięcia. Przez 30 dni możesz je przywrócić — wystarczy się zalogować.</Alert>
      )}
      <LoginForm oauthError={blad === "oauth"} lockedFor={lockSeconds(proby)} />
    </div>
  );
}

export default function LogowaniePage(props: PageProps<"/logowanie">) {
  return (
    <Suspense fallback={null}>
      <Formularz searchParams={props.searchParams} />
    </Suspense>
  );
}
