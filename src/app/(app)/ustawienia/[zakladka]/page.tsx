import { Suspense } from "react";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { todayIso } from "@/components/controls/calendar-math";
import { Button, Card, CardDescription, CardHeader, CardTitle } from "@/components/controls";
import { ModuleHeader } from "@/components/shell/module-header";
import { AccountCard } from "@/features/settings/account-card";
import { loadCalendarSettings } from "@/features/calendar/settings";
import { CalendarSettingsCard } from "@/features/settings/calendar-card";
import { CategoriesCard } from "@/features/settings/categories-card";
import { DeleteAccountCard } from "@/features/settings/delete-account-card";
import { ExportCard } from "@/features/settings/export-card";
import { GoalsCard } from "@/features/settings/goals-card";
import { SportCard } from "@/features/settings/sport-card";
import { activityKinds } from "@/features/sport/activities";
import { trackedWithDefaults } from "@/features/today/model";
import { PasswordCard } from "@/features/settings/password-card";
import { ProfileCard } from "@/features/settings/profile-card";
import { SessionsCard } from "@/features/settings/sessions-card";
import { VaultCard } from "@/features/settings/vault-card";
import { loadTrash } from "@/features/pages/actions";
import {
  SETTINGS_TABS,
  SettingsTabs,
  type SettingsTabSlug,
} from "@/features/settings/settings-tabs";
import { getAvatarUrl } from "@/features/profile/avatar-url";
import { mapHabits } from "@/features/habits/load-habits";
import { scheduleOn, archivedSince } from "@/features/habits/model";
import { describeSchedule } from "@/features/habits/text";
import { NotificationsTab } from "@/features/notifications/notifications-card";
import { describeUserAgent } from "@/lib/user-agent";
import { safeTimezone, timezoneOptions } from "@/lib/time/timezones";
import { createClient } from "@/lib/supabase/server";
import { loadPlan, loadUsage } from "@/features/plan/load-plan";
import { PlanView } from "@/features/plan/plan-view";

// Karty Profil i Cele z zapisanymi wartościami (dane zależą od ciasteczek → connection + Suspense)
async function Ogolne() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const { data: profil } = await supabase
    .from("profiles")
    .select(
      "display_name, avatar_path, timezone, weight_kg, height_cm, sleep_goal_min, workouts_goal_on, km_goal_on, weekly_workouts_goal, weekly_km_goal, currency, week_start, sleep_bedtime, tracked_sports",
    )
    .eq("user_id", user.id)
    .maybeSingle();

  // Własne rodzaje aktywności (karta „Twój sport” dokłada je do wbudowanych)
  const { data: rodzaje } = await supabase
    .from("activity_kinds")
    .select("name, color, has_distance")
    .eq("user_id", user.id)
    .order("name");

  // Podpisany adres zdjęcia (null → inicjały)
  const avatarUrl = await getAvatarUrl(supabase, profil?.avatar_path);
  const strefa = safeTimezone(profil?.timezone);
  // Liczba pozycji na przycisku kosza; błąd odczytu = przycisk bez liczby
  const kosz = await loadTrash();
  const wKoszu = kosz.ok ? kosz.pages.length + kosz.rows.length : 0;
  const waluta = profil?.currency;
  return (
    <>
      <ProfileCard
        userId={user.id}
        avatarUrl={avatarUrl}
        saved={{
          name: profil?.display_name ?? "",
          tz: strefa,
          kg: profil?.weight_kg != null ? String(profil.weight_kg) : "",
          cm: profil?.height_cm != null ? String(profil.height_cm) : "",
        }}
        // Zapisana strefa spoza 6 podstawowych też trafia na listę
        timezones={timezoneOptions(new Date(), strefa)}
      />
      <GoalsCard
        saved={{
          sleep: profil?.sleep_goal_min ?? 480,
          bed: (profil?.sleep_bedtime ?? "23:00").slice(0, 5),
          // Brak liczby treningów (konta sprzed celu treningowego) = 3
          trOn: profil?.workouts_goal_on ?? true,
          kmOn: profil?.km_goal_on ?? true,
          tr:
            profil?.weekly_workouts_goal != null
              ? String(profil.weekly_workouts_goal)
              : "3",
          // Ułamek kilometrów z polskim przecinkiem (22.5 -> "22,5")
          km:
            profil?.weekly_km_goal != null
              ? String(profil.weekly_km_goal).replace(".", ",")
              : "25",
          cur:
            waluta === "EUR" || waluta === "USD" || waluta === "GBP"
              ? waluta
              : "PLN",
          week: profil?.week_start === "sun" ? "sun" : "mon",
        }}
      />
      <SportCard
        saved={trackedWithDefaults(profil?.tracked_sports)}
        kinds={activityKinds(rodzaje ?? []).map((k) => ({ name: k.name, color: k.color }))}
      />
      <Card data-testid="karta-kosz">
        <CardHeader className="pb-5">
          <div>
            <CardTitle as="h2">Kosz</CardTitle>
            <CardDescription>
              Usunięte strony i wiersze znikają na dobre po 30 dniach.
            </CardDescription>
          </div>
          <Button asChild>
            <Link href="/ustawienia/kosz">
              {wKoszu > 0 ? `Otwórz kosz (${wKoszu})` : "Otwórz kosz"}
            </Link>
          </Button>
        </CardHeader>
      </Card>
      <p className="m-0 text-xs text-muted-foreground max-[799px]:px-4">
        E-mail, hasło, sesje i usunięcie konta są w{" "}
        <Link href="/ustawienia/konto" className="font-medium text-foreground no-underline hover:underline">
          Konto i bezpieczeństwo →
        </Link>
      </p>
    </>
  );
}

// Konto i bezpieczeństwo: e-mail, hasło, sesje, eksport, usunięcie (dane zależą od ciasteczek → connection + Suspense)
async function Konto({
  searchParams,
}: {
  searchParams: Promise<{ email?: string | string[] }>;
}) {
  await connection();
  // ?email=potwierdzono dopisuje auth/confirm po kliknięciu linku ze zmiany adresu (czytane tu, w Suspense)
  const emailConfirmed = (await searchParams).email === "potwierdzono";
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const { data: profil } = await supabase
    .from("profiles")
    .select("timezone")
    .eq("user_id", user.id)
    .maybeSingle();
  // Czy konto ma hasło: z bazy (konto Google może ustawić hasło linkiem, bez tożsamości „email”);
  // stara baza bez funkcji → tożsamość „email” jak dotąd
  const { data: maHaslo, error: bladHasla } =
    await supabase.rpc("my_has_password");
  const hasPassword = bladHasla
    ? (user.identities ?? []).some((t) => t.provider === "email")
    : maHaslo === true;
  const biezaca = describeUserAgent((await headers()).get("user-agent"));

  // Lista sesji z bazy; stara baza bez funkcji albo błąd → sama bieżąca sesja z nagłówka
  const { data: sesje, error: bladSesji } =
    await supabase.rpc("list_my_sessions");
  const lista = (sesje ?? []).map((s) => {
    const opis = describeUserAgent(s.user_agent);
    return {
      id: s.id,
      label: opis.label,
      mobile: opis.mobile,
      lastActiveAt: s.last_active_at,
      current: s.is_current,
    };
  });

  return (
    <>
      <AccountCard
        email={user.email ?? ""}
        newEmail={user.new_email ?? null}
        hasPassword={hasPassword}
        emailConfirmed={emailConfirmed}
      />
      <PasswordCard hasPassword={hasPassword} email={user.email ?? ""} />
      <SessionsCard
        sessions={bladSesji ? [] : lista}
        loadError={!!bladSesji}
        currentLabel={biezaca.label}
        currentMobile={biezaca.mobile}
        timeZone={safeTimezone(profil?.timezone)}
      />
      <ExportCard />
      <DeleteAccountCard />
    </>
  );
}

// Sejf: liczba haseł z serwera (same wiersze, bez wartości); reszta karty działa w przeglądarce
async function Sejf() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const { count, error } = await supabase
    .from("page_rows")
    .select("id, page_blocks!inner(deleted_at, pages!inner(is_system, deleted_at))", { count: "exact", head: true })
    .eq("user_id", user.id)
    .is("deleted_at", null)
    .is("page_blocks.deleted_at", null)
    .eq("page_blocks.pages.is_system", true)
    .eq("page_blocks.pages.template_key", "passwords");
  return <VaultCard liczbaHasel={error ? undefined : (count ?? 0)} />;
}

// Powiadomienia: ustawienia, urządzenia push i przypomnienia nawyków (dane zależą od ciasteczek → connection + Suspense)
async function Powiadomienia() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const [profilRes, ustawieniaRes, extraRes, urzadzeniaRes, nawykiRes, wersjeRes] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("timezone")
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase
        .from("notification_settings")
        .select(
          "habits_enabled, before_block_min, renewals_enabled, quiet_enabled, quiet_from, quiet_to",
        )
        .eq("user_id", user.id)
        .maybeSingle(),
      // Nowe kolumny osobnym odczytem: na bazie sprzed migracji kończy się błędem (→ extra: null), a reszta działa
      supabase
        .from("notification_settings")
        .select("sport_enabled, records_enabled, streaks_enabled, renewed_enabled")
        .eq("user_id", user.id)
        .maybeSingle(),
      // Bez kluczy urządzenia (p256dh, auth); endpoint tylko do rozpoznania tej przeglądarki („TO”)
      supabase
        .from("push_subscriptions")
        .select("id, endpoint, label, enabled, created_at, last_seen_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: true }),
      // Nawyki w kolejności modułu Nawyki
      supabase
        .from("habits")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true }),
      supabase
        .from("habit_schedules")
        .select("*")
        .eq("user_id", user.id)
        .order("valid_from", { ascending: true }),
    ]);
  // Błąd odczytu nawyków ma trafić do granicy błędu trasy (jak w module Nawyki), a nie pokazać pustą listę
  if (nawykiRes.error) throw new Error(nawykiRes.error.message);
  if (wersjeRes.error) throw new Error(wersjeRes.error.message);

  const strefa = safeTimezone(profilRes.data?.timezone);
  const dzis = todayIso(strefa);
  // Brak wiersza ustawień = wartości domyślne kolumn (nawyki wył., blok 5 min, odnowienia wł., cisza 23:00–07:00)
  const u = ustawieniaRes.data;
  // Zarchiwizowane nawyki nie przypominają, więc nie ma ich na liście godzin
  const nawyki = mapHabits(nawykiRes.data ?? [], wersjeRes.data ?? [])
    .filter((h) => archivedSince(h, dzis) === null)
    .map((h) => {
      // Obowiązująca dziś wersja; gdy wszystkie są w przyszłości — pierwsza
      const wersja = scheduleOn(h, dzis) ?? h.schedules[0];
      return {
        id: h.id,
        name: h.name,
        schedule: wersja ? describeSchedule(wersja) : "",
        remindAt: h.remindAt,
      };
    });
  // Stara baza bez tabeli push_subscriptions → komunikat w karcie „Urządzenia”, reszta działa
  const urzadzenia = (urzadzeniaRes.data ?? []).map((d) => ({
    id: d.id,
    endpoint: d.endpoint,
    label: d.label,
    // Etykieta „{Przeglądarka} · {System}” z describeUserAgent: telefony i tablety po nazwie systemu
    mobile: /· (iPhone|iPad|Android)$/.test(d.label),
    enabled: d.enabled,
    lastSeenAt: d.last_seen_at,
    createdAt: d.created_at,
  }));

  return (
    <NotificationsTab
      settings={{
        habits: u?.habits_enabled ?? false,
        block: u ? u.before_block_min !== null : true,
        renewals: u?.renewals_enabled ?? true,
        quiet: u?.quiet_enabled ?? false,
        // kolumny time wracają jako 'HH:MM:SS'
        quietFrom: u?.quiet_from?.slice(0, 5) ?? "23:00",
        quietTo: u?.quiet_to?.slice(0, 5) ?? "07:00",
        extra: extraRes.error
          ? null
          : {
              sport: extraRes.data?.sport_enabled ?? true,
              records: extraRes.data?.records_enabled ?? true,
              streaks: extraRes.data?.streaks_enabled ?? true,
              renewed: extraRes.data?.renewed_enabled ?? false,
            },
      }}
      devices={urzadzenia}
      devicesLoadError={!!urzadzeniaRes.error}
      habits={nawyki}
      timeZone={strefa}
    />
  );
}

// Plakietka Free / Pro przy zakładce (czytana osobno, żeby nawigacja nie czekała na profil)
async function Zakladki({ active }: { active: SettingsTabSlug }) {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return <SettingsTabs active={active} plan={user ? await loadPlan(supabase, user.id) : undefined} />;
}

// Plan i płatności: plan z profilu i wykorzystanie limitów
async function PlanIPlatnosci() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const [plan, usage] = await Promise.all([loadPlan(supabase, user.id), loadUsage(supabase, user.id)]);
  return <PlanView plan={plan ?? "free"} usage={usage} />;
}

// Karty Widok i Kategorie (kategorie w kolejności z bazy) (dane zależą od ciasteczek → connection + Suspense)
async function Kalendarz() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const [{ data }, ustawienia] = await Promise.all([
    supabase
      .from("categories")
      .select("id, name, color, position, is_system, hidden")
      .eq("user_id", user.id)
      .order("position", { ascending: true }),
    loadCalendarSettings(supabase, user.id),
  ]);
  return (
    <>
      <CalendarSettingsCard settings={ustawienia} />
      <CategoriesCard categories={data ?? []} />
    </>
  );
}

export default async function ZakladkaPage({
  params,
  searchParams,
}: {
  params: Promise<{ zakladka: string }>;
  searchParams: Promise<{ email?: string | string[] }>;
}) {
  const { zakladka } = await params;
  const tab = SETTINGS_TABS.find((t) => t.slug === zakladka);
  if (!tab) notFound();

  return (
    <>
      {/* Telefon (CMSettings*): „Wstecz” → indeks /ustawienia i nazwa zakładki na środku; web: okruszki */}
      <ModuleHeader
        title={tab.label}
        webParent="Ustawienia"
        phoneBack={{ href: "/ustawienia", label: "Wstecz" }}
        phoneCenterTitle
      />
      <div className="flex w-full max-w-[1100px] items-start gap-8 px-6 py-7 max-[799px]:flex-col max-[799px]:items-stretch max-[799px]:gap-4 max-[799px]:px-4 max-[799px]:pt-4 max-[799px]:pb-6">
        <Suspense fallback={<SettingsTabs active={tab.slug as SettingsTabSlug} />}>
          <Zakladki active={tab.slug as SettingsTabSlug} />
        </Suspense>
        <div className="flex min-w-0 max-w-[840px] flex-1 flex-col gap-6 max-[799px]:w-full max-[799px]:gap-4">
          <div className="max-[799px]:hidden">
            <h2 className="m-0 text-2xl font-semibold tracking-[-0.02em]">
              {tab.label}
            </h2>
            <p className="m-0 mt-1 text-muted-foreground">{tab.description}</p>
          </div>
          {tab.slug === "ogolne" ? (
            <Suspense fallback={null}>
              <Ogolne />
            </Suspense>
          ) : tab.slug === "konto" ? (
            <Suspense fallback={null}>
              <Konto searchParams={searchParams} />
            </Suspense>
          ) : tab.slug === "plan" ? (
            <Suspense fallback={null}>
              <PlanIPlatnosci />
            </Suspense>
          ) : tab.slug === "kalendarz" ? (
            <Suspense fallback={null}>
              <Kalendarz />
            </Suspense>
          ) : tab.slug === "sejf" ? (
            <Suspense fallback={null}>
              <Sejf />
            </Suspense>
          ) : (
            <Suspense fallback={null}>
              <Powiadomienia />
            </Suspense>
          )}
        </div>
      </div>
    </>
  );
}
