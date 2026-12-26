import type { Metadata } from "next";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { Suspense } from "react";

import { Alert } from "@/components/auth/parts";
import { LoginForm } from "@/features/auth/login-form";
import { ATTEMPTS_COOKIE, lockSeconds, readAttempts } from "@/lib/auth/login-attempts";
import { APP_NAME } from "@/lib/brand";

export const metadata: Metadata = { title: `Logowanie — ${APP_NAME}` };

// The fallback is null, not a second form: otherwise the HTML has two copies of the form (duplicate fields and buttons)
async function LoginContent({ searchParams }: { searchParams: PageProps<"/logowanie">["searchParams"] }) {
  // The lockout is counted from the current time
  await connection();
  const { blad: error, konto: account } = await searchParams;
  const attempts = readAttempts((await cookies()).get(ATTEMPTS_COOKIE)?.value);
  return (
    <div className="flex flex-col gap-4">
      {/* After "Usuń konto" in the settings */}
      {account === "usuniete" && (
        <Alert>Konto oznaczone do usunięcia. Przez 30 dni możesz je przywrócić — wystarczy się zalogować.</Alert>
      )}
      <LoginForm oauthError={error === "oauth"} lockedFor={lockSeconds(attempts)} />
    </div>
  );
}

export default function LoginPage(props: PageProps<"/logowanie">) {
  return (
    <Suspense fallback={null}>
      <LoginContent searchParams={props.searchParams} />
    </Suspense>
  );
}
