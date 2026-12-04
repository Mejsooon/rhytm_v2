import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { AuthAside, AuthDeletionTimeline } from "@/components/auth/auth-aside";
import { AuthShell } from "@/components/auth/auth-shell";
import { Button } from "@/components/controls/button";
import { signOut } from "@/features/auth/actions";
import { DZIEN_MS, terminUsuniecia } from "@/features/settings/deletion-date";
import { RestoreAccount } from "@/features/settings/restore-account";
import { createClient } from "@/lib/supabase/server";
import { safeTimezone } from "@/lib/time/timezones";

export const metadata: Metadata = { title: "Konto czeka na usunięcie — rhytm" };

// Dane konta zależą od ciasteczek — czytamy je pod Suspense, ramka może zostać wstępnie wyrenderowana.
// Proxy wpuszcza tu tylko zalogowanego z prośbą o usunięcie; bez niej wracamy do aplikacji.
async function Ekran() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const { data: profil, error } = await supabase
    .from("profiles")
    .select("deletion_requested_at, timezone")
    .eq("user_id", user.id)
    .maybeSingle();
  // Błąd odczytu: zostajemy na ekranie (bez daty), żeby nie odbijać się między proxy a /dzis
  if (!error && !profil?.deletion_requested_at) redirect("/dzis");

  const requestedAt = profil?.deletion_requested_at ?? "";
  const timeZone = safeTimezone(profil?.timezone);

  // Daty panelu (DD.MM w strefie profilu): zgłoszenie (z „ · dziś”), 7 dni przed usunięciem, usunięcie
  const usuniecie = terminUsuniecia(requestedAt);
  const dzienMiesiac = new Intl.DateTimeFormat("pl-PL", {
    day: "2-digit",
    month: "2-digit",
    timeZone,
  });
  const teraz = new Date();
  const dzis = dzienMiesiac.format(teraz);
  // Bez poprawnej daty prośby (błąd odczytu) panelu nie ma
  const zgloszenie = usuniecie === null ? "" : dzienMiesiac.format(new Date(requestedAt));
  const aside =
    usuniecie === null ? undefined : (
      <AuthAside
        pill="usunięcie na stałe"
        title="Masz 30 dni na zmianę decyzji."
        text={`Do ${dzienMiesiac.format(new Date(usuniecie))} wszystko jest na miejscu. Potem danych nie da się odzyskać.`}
        label="Harmonogram usunięcia konta"
        variant="neutral"
      >
        <AuthDeletionTimeline
          requested={zgloszenie === dzis ? `${zgloszenie} · dziś` : zgloszenie}
          reminder={dzienMiesiac.format(new Date(usuniecie - 7 * DZIEN_MS))}
          deletion={dzienMiesiac.format(new Date(usuniecie))}
          daysLeft={Math.ceil((usuniecie - teraz.getTime()) / DZIEN_MS)}
        />
      </AuthAside>
    );

  return (
    <AuthShell
      aside={aside}
      headerSlot={
        <form action={signOut}>
          <Button type="submit" variant="secondary" size="md">
            Wyloguj się
          </Button>
        </form>
      }
    >
      <RestoreAccount
        email={user.email ?? ""}
        requestedAt={requestedAt}
        timeZone={timeZone}
      />
    </AuthShell>
  );
}

export default function KontoUsunietePage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-white min-[800px]:bg-panel" />}>
      <Ekran />
    </Suspense>
  );
}
