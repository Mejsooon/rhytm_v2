import { cache, createElement, Suspense } from "react";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { todayIso } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { ModuleHeader } from "@/components/shell/module-header";
import { AppearanceCard } from "@/features/settings/appearance-card";
import { AccountCard } from "@/features/settings/account-card";
import { loadCalendarSettings } from "@/features/calendar/settings";
import { CalendarSettingsCard } from "@/features/settings/calendar-card";
import { CategoriesCard } from "@/features/settings/categories-card";
import { DeleteAccountCard } from "@/features/settings/delete-account-card";
import { DEFAULT_KCAL, type GoalKind } from "@/features/food/goals";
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
import { AutosaveBadge, AutosaveProvider } from "@/features/settings/autosave";
import { BTN_S, Row, Section } from "@/features/settings/section";
import { daysLeft, leftLabel, trashItems } from "@/features/settings/trash-model";
import { FLAG_KEYS } from "@/features/notifications/kinds";
import { plPlural } from "@/features/sport/model";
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
      "display_name, avatar_path, timezone, weight_kg, height_cm, sleep_goal_min, workouts_goal_on, km_goal_on, weekly_workouts_goal, weekly_km_goal, currency, week_start, sleep_bedtime, tracked_sports, clock, learn_goal_hours",
    )
    .eq("user_id", user.id)
    .maybeSingle();

  // Własne rodzaje aktywności (karta „Twój sport” dokłada je do wbudowanych)
  const { data: rodzaje } = await supabase
    .from("activity_kinds")
    .select("name, color, has_distance")
    .eq("user_id", user.id)
    .order("name");

  // Obowiązujący cel odżywiania: ostatni zapisany. Błąd do granicy błędu, żeby nie pokazać domyślnego zamiast własnego.
  const { data: odzywianie, error: bladCelu } = await supabase
    .from("food_goals")
    .select("base_kcal, goal, own, protein_g, fat_g")
    .eq("user_id", user.id)
    .order("valid_from", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (bladCelu) throw new Error(bladCelu.message);

  // Podpisany adres zdjęcia (null → inicjały)
  const avatarUrl = await getAvatarUrl(supabase, profil?.avatar_path);
  const strefa = safeTimezone(profil?.timezone);
  const clock = profil?.clock === "12" ? "12" : "24";
  const kosz = await loadTrash();
  const wKoszu = kosz.ok ? trashItems(kosz, { symbol: "", clock }) : [];
  const waluta = profil?.currency;
  return (
    <>
      <ProfileCard
        userId={user.id}
        avatarUrl={avatarUrl}
        saved={{
          name: profil?.display_name ?? "",
          tz: strefa,
          kg: profil?.weight_kg != null ? String(profil.weight_kg).replace(".", ",") : "",
          cm: profil?.height_cm != null ? String(profil.height_cm).replace(".", ",") : "",
        }}
        // Zapisana strefa spoza 6 podstawowych też trafia na listę
        timezones={timezoneOptions(new Date(), strefa)}
      />
      <GoalsCard
        weightKg={profil?.weight_kg ?? null}
        saved={{
          sleep: profil?.sleep_goal_min ?? 480,
          bed: (profil?.sleep_bedtime ?? "23:00").slice(0, 5),
          workoutsOn: profil?.workouts_goal_on ?? true,
          // Brak liczby treningów (konta sprzed celu treningowego) = 3
          workouts: profil?.weekly_workouts_goal ?? 3,
          week: profil?.week_start === "sun" ? "sun" : "mon",
          learn: profil?.learn_goal_hours ?? 5,
        }}
        food={{
          kcal: odzywianie?.base_kcal ?? DEFAULT_KCAL,
          goal: (odzywianie?.goal as GoalKind | undefined) ?? "keep",
          ownMacro: odzywianie?.own ?? false,
          // Bez zapisanych liczb „Własne” zaczyna od tych z makiety
          protein: odzywianie?.protein_g ?? 130,
          fat: odzywianie?.fat_g ?? 70,
        }}
      />
      <SportCard
        saved={trackedWithDefaults(profil?.tracked_sports)}
        run={{ kmOn: profil?.km_goal_on ?? true, km: profil?.weekly_km_goal ?? 25 }}
        kinds={activityKinds(rodzaje ?? []).map((k) => ({ name: k.name, color: k.color }))}
      />
      <AppearanceCard clock={clock} currency={waluta === "EUR" || waluta === "USD" || waluta === "GBP" ? waluta : "PLN"} />
      <Section testId="karta-kosz" nr="06" title="Kosz" description="Usunięte nawyki, wpisy z modułów i bloki znikają na dobre po 30 dniach.">
        <Row
          title={!kosz.ok ? "Nie udało się wczytać kosza" : wKoszu.length === 0 ? "Kosz jest pusty" : `${plPlural(wKoszu.length, "element", "elementy", "elementów")} w koszu`}
          description={wKoszu.length > 0 && `Najbliższy zniknie ${leftLabel(daysLeft(wKoszu[0].deletedAt, new Date().getTime()))}`}
        >
          <Button asChild variant="outline" className={BTN_S}>
            <Link href="/ustawienia/kosz">Otwórz kosz</Link>
          </Button>
        </Row>
      </Section>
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
  return <VaultCard passwordCount={error ? undefined : (count ?? 0)} />;
}

// Powiadomienia: ustawienia, urządzenia push i przypomnienia nawyków (dane zależą od ciasteczek → connection + Suspense)
async function Powiadomienia() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const [profilRes, ustawieniaRes, urzadzeniaRes, nawykiRes, wersjeRes] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("timezone")
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase.from("notification_settings").select("*").eq("user_id", user.id).maybeSingle(),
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
  if (ustawieniaRes.error) throw new Error(ustawieniaRes.error.message);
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
        icon: h.icon,
        color: h.color,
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
        // Brak wiersza = wartości domyślne kolumn
        ...(Object.fromEntries(
          FLAG_KEYS.map((k) => [k, u ? u[`${k}_enabled`] : !["summary", "week", "renewed", "bedtime"].includes(k)]),
        ) as Record<(typeof FLAG_KEYS)[number], boolean>),
      }}
      devices={urzadzenia}
      devicesLoadError={!!urzadzeniaRes.error}
      habits={nawyki}
      timeZone={strefa}
    />
  );
}

// Plan konta czytany raz na żądanie: plakietka zakładki, opis Plan i widok planu dzielą jeden odczyt
const planKonta = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user ? await loadPlan(supabase, user.id) : undefined;
});

// Plakietka Free / Pro przy zakładce (czytana osobno, żeby nawigacja nie czekała na profil)
async function Zakladki({ active }: { active: SettingsTabSlug }) {
  await connection();
  return <SettingsTabs active={active} plan={await planKonta()} />;
}

// Plan i płatności: plan z profilu i wykorzystanie limitów
async function PlanIPlatnosci() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const [plan, usage] = await Promise.all([planKonta(), loadUsage(supabase, user.id)]);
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
  // Jedno zapytanie „head” z licznikiem na kategorię, równolegle: bez pobierania wierszy, więc limit 1000 wierszy PostgREST nie zaniża liczby
  const kategorie = data ?? [];
  const liczniki = await Promise.all(
    kategorie.map((k) =>
      supabase
        .from("blocks")
        .select("id", { count: "exact", head: true })
        .eq("user_id", user.id)
        .eq("category_id", k.id),
    ),
  );
  const liczbaBlokow: Record<string, number> = {};
  kategorie.forEach((k, i) => {
    liczbaBlokow[k.id] = liczniki[i].count ?? 0;
  });
  return (
    <>
      <CalendarSettingsCard settings={ustawienia} />
      <CategoriesCard categories={kategorie} blockCounts={liczbaBlokow} />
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

  const Zakladka = { ogolne: Ogolne, plan: PlanIPlatnosci, kalendarz: Kalendarz, sejf: Sejf, powiadomienia: Powiadomienia };
  return (
    <AutosaveProvider>
      <ModuleHeader title={tab.label} webParent="Ustawienia" webBefore={<AutosaveBadge />} />
      <div className="box-border flex w-full flex-col gap-6 px-7 pt-6 pb-10">
        <div>
          <span className="kk">
            :: 01 · Ustawienia · <b>{tab.label}</b>
          </span>
          <h2 className="m-0 mt-1.5 font-[family-name:var(--font-dm-sans)] text-[44px] leading-[46px] font-medium tracking-[-.04em]">
            Ustawienia<span className="text-[#8a8a86]"> / {tab.short}</span>
          </h2>
          <p className="m-0 mt-1.5 text-sm leading-5 text-[#52525b]">{tab.description}</p>
        </div>
        <Suspense fallback={<SettingsTabs active={tab.slug} />}>
          <Zakladki active={tab.slug} />
        </Suspense>
        <div className="flex min-w-0 flex-col">
          <Suspense fallback={null}>{tab.slug === "konto" ? <Konto searchParams={searchParams} /> : createElement(Zakladka[tab.slug])}</Suspense>
        </div>
      </div>
    </AutosaveProvider>
  );
}
