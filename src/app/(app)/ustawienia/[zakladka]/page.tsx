import { cache, createElement, Suspense } from "react";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { todayIso } from "@/components/controls/calendar-math";
import { PageHeading } from "@/components/page-heading";
import { Button } from "@/components/ui/button";
import { ModuleHeader } from "@/components/shell/module-header";
import { hasConsent, isOutdated } from "@/features/assistant/access";
import { loadEnabledAccess } from "@/features/assistant/load-chat";
import { loadHistorySummary, loadUsage as loadAssistantUsage } from "@/features/assistant/load-conversations";
import { loadRecentRows, toView } from "@/features/assistant/changes/change-store";
import { loadMemories } from "@/features/assistant/memory/memory-store";
import { offeredModules } from "@/features/assistant/sources";
import { AssistantTab } from "@/features/settings/assistant-tab";
import { AppearanceCard } from "@/features/settings/appearance-card";
import { AccountCard } from "@/features/settings/account-card";
import { loadCalendarSettings } from "@/features/calendar/settings";
import { CalendarSettingsCard } from "@/features/settings/calendar-card";
import { CategoriesCard } from "@/features/settings/categories-card";
import { DesktopCard } from "@/features/settings/desktop-card";
import { DeleteAccountCard } from "@/features/settings/delete-account-card";
import { DEFAULT_KCAL, type GoalKind } from "@/features/food/goals";
import { ExportCard } from "@/features/settings/export-card";
import { GoalsCard } from "@/features/settings/goals-card";
import { HealthCard } from "@/features/health/health-card";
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
import { loadTripProfile } from "@/features/travel/load-travel";
import { getAvatarUrl } from "@/features/profile/avatar-url";
import { mapHabits } from "@/features/habits/load-habits";
import { scheduleOn, archivedSince } from "@/features/habits/model";
import { describeSchedule } from "@/features/habits/text";
import { NotificationsTab } from "@/features/notifications/notifications-card";
import { describeUserAgent, isDesktopApp } from "@/lib/user-agent";
import { safeTimezone, timezoneOptions } from "@/lib/time/timezones";
import { createClient } from "@/lib/supabase/server";
import { loadAssistantEnabled, loadPlan, loadUsage } from "@/features/plan/load-plan";
import { PlanView } from "@/features/plan/plan-view";

async function General() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const { data: profile } = await supabase
    .from("profiles")
    .select(
      "display_name, avatar_path, timezone, weight_kg, height_cm, sleep_goal_min, workouts_goal_on, km_goal_on, weekly_workouts_goal, weekly_km_goal, currency, week_start, sleep_bedtime, tracked_sports, clock, learn_goal_hours, health_consent",
    )
    .eq("user_id", user.id)
    .maybeSingle();

  // The user's own activity kinds; the sport card adds them to the built-in ones
  const { data: kinds } = await supabase
    .from("activity_kinds")
    .select("name, color, has_distance")
    .eq("user_id", user.id)
    .order("name");

  // The current food goal is the last saved one. An error goes to the error boundary, so the default never shows
  // instead of the user's own.
  const { data: foodGoal, error: goalError } = await supabase
    .from("food_goals")
    .select("base_kcal, goal, own, protein_g, fat_g")
    .eq("user_id", user.id)
    .order("valid_from", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (goalError) throw new Error(goalError.message);

  const avatarUrl = await getAvatarUrl(supabase, profile?.avatar_path);
  const timeZone = safeTimezone(profile?.timezone);
  // Numbers of the last cards: sport is hidden without the health consent, "Aplikacja" is only in the desktop app
  const desktop = isDesktopApp((await headers()).get("user-agent"));
  const next = profile?.health_consent !== false ? 6 : 5;
  const clock = profile?.clock === "12" ? "12" : "24";
  const trash = await loadTrash();
  const trashed = trash.ok ? trashItems(trash, { symbol: "", clock }) : [];
  const currency = profile?.currency;
  return (
    <>
      <ProfileCard
        userId={user.id}
        avatarUrl={avatarUrl}
        saved={{
          name: profile?.display_name ?? "",
          tz: timeZone,
          kg: profile?.weight_kg != null ? String(profile.weight_kg).replace(".", ",") : "",
          cm: profile?.height_cm != null ? String(profile.height_cm).replace(".", ",") : "",
        }}
        // A saved zone outside the 6 basic ones is also on the list
        timezones={timezoneOptions(new Date(), timeZone)}
      />
      <GoalsCard
        weightKg={profile?.weight_kg ?? null}
        saved={{
          sleep: profile?.sleep_goal_min ?? 480,
          bed: (profile?.sleep_bedtime ?? "23:00").slice(0, 5),
          workoutsOn: profile?.workouts_goal_on ?? true,
          // No workout count (accounts older than the workout goal) = 3
          workouts: profile?.weekly_workouts_goal ?? 3,
          week: profile?.week_start === "sun" ? "sun" : "mon",
          learn: profile?.learn_goal_hours ?? 5,
        }}
        food={{
          kcal: foodGoal?.base_kcal ?? DEFAULT_KCAL,
          goal: (foodGoal?.goal as GoalKind | undefined) ?? "keep",
          ownMacro: foodGoal?.own ?? false,
          // Without saved numbers "Własne" starts from the ones in the mockup
          protein: foodGoal?.protein_g ?? 130,
          fat: foodGoal?.fat_g ?? 70,
        }}
      />
      {profile?.health_consent !== false && (
        <SportCard
          saved={trackedWithDefaults(profile?.tracked_sports)}
          run={{ kmOn: profile?.km_goal_on ?? true, km: profile?.weekly_km_goal ?? 25 }}
          kinds={activityKinds(kinds ?? []).map((k) => ({ name: k.name, color: k.color }))}
        />
      )}
      <AppearanceCard clock={clock} currency={currency === "EUR" || currency === "USD" || currency === "GBP" ? currency : "PLN"} />
      {desktop && <DesktopCard nr={`0${next}`} />}
      <Section testId="trash-card" nr={`0${desktop ? next + 1 : next}`} title="Kosz" description="Usunięte nawyki, wpisy z modułów i bloki znikają na dobre po 30 dniach.">
        <Row
          title={!trash.ok ? "Nie udało się wczytać kosza" : trashed.length === 0 ? "Kosz jest pusty" : `${plPlural(trashed.length, "element", "elementy", "elementów")} w koszu`}
          description={trashed.length > 0 && `Najbliższy zniknie ${leftLabel(daysLeft(trashed[0].deletedAt, new Date().getTime()))}`}
        >
          <Button asChild variant="outline" className={BTN_S}>
            <Link href="/ustawienia/kosz">Otwórz kosz</Link>
          </Button>
        </Row>
      </Section>
    </>
  );
}

async function Account({
  searchParams,
}: {
  searchParams: Promise<{ email?: string | string[] }>;
}) {
  await connection();
  // auth/confirm adds `?email=potwierdzono` after a click on the link from an address change
  const emailConfirmed = (await searchParams).email === "potwierdzono";
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const { data: profile } = await supabase
    .from("profiles")
    .select("timezone, health_consent, health_consent_at, health_hold")
    .eq("user_id", user.id)
    .maybeSingle();
  // Does the account have a password: from the database (a Google account can set one with a link, without an "email"
  // identity); an old database without the function → the "email" identity
  const { data: passwordSet, error: passwordError } =
    await supabase.rpc("my_has_password");
  const hasPassword = passwordError
    ? (user.identities ?? []).some((identity) => identity.provider === "email")
    : passwordSet === true;
  const currentDevice = describeUserAgent((await headers()).get("user-agent"));

  // An old database without the function or an error → only the current session, from the header
  const { data: sessions, error: sessionsError } =
    await supabase.rpc("list_my_sessions");
  const sessionList = (sessions ?? []).map((s) => {
    const device = describeUserAgent(s.user_agent);
    return {
      id: s.id,
      label: device.label,
      mobile: device.mobile,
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
        hasGoogle={(user.identities ?? []).some((identity) => identity.provider === "google")}
        emailConfirmed={emailConfirmed}
      />
      <PasswordCard hasPassword={hasPassword} email={user.email ?? ""} />
      <SessionsCard
        sessions={sessionsError ? [] : sessionList}
        loadError={!!sessionsError}
        currentLabel={currentDevice.label}
        currentMobile={currentDevice.mobile}
        timeZone={safeTimezone(profile?.timezone)}
      />
      <ExportCard userId={user.id} />
      {/* A read error hides the card instead of showing a wrong state */}
      {profile && (
        <HealthCard
          consent={profile.health_consent !== false}
          decidedAt={profile.health_consent_at}
          waiting={profile.health_hold !== null}
          timeZone={safeTimezone(profile.timezone)}
        />
      )}
      <DeleteAccountCard />
    </>
  );
}

// The server counts passwords without reading their values; the rest of the card works in the browser
async function Vault() {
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

async function Notifications() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const [profileRes, settingsRes, devicesRes, habitsRes, schedulesRes] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("timezone")
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase.from("notification_settings").select("*").eq("user_id", user.id).maybeSingle(),
      // Without device keys (p256dh, auth); the endpoint only recognizes this browser ("TO")
      supabase
        .from("push_subscriptions")
        .select("id, endpoint, label, enabled, created_at, last_seen_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: true }),
      // Habits in the order of the habits module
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
  // A habit read error goes to the route's error boundary instead of showing an empty list
  if (settingsRes.error) throw new Error(settingsRes.error.message);
  if (habitsRes.error) throw new Error(habitsRes.error.message);
  if (schedulesRes.error) throw new Error(schedulesRes.error.message);

  const timeZone = safeTimezone(profileRes.data?.timezone);
  const today = todayIso(timeZone);
  // No settings row = column defaults (habits off, block 5 min, renewals on, quiet hours 23:00–07:00)
  const settings = settingsRes.data;
  // Archived habits send no reminders, so they are not on the list of hours
  const habits = mapHabits(habitsRes.data ?? [], schedulesRes.data ?? [])
    .filter((h) => archivedSince(h, today) === null)
    .map((h) => {
      // The schedule valid today; when all are in the future, the first one
      const schedule = scheduleOn(h, today) ?? h.schedules[0];
      return {
        id: h.id,
        name: h.name,
        icon: h.icon,
        color: h.color,
        schedule: schedule ? describeSchedule(schedule) : "",
        remindAt: h.remindAt,
      };
    });
  // An old database without the push_subscriptions table → a message in the devices card, the rest works
  const devices = (devicesRes.data ?? []).map((d) => ({
    id: d.id,
    endpoint: d.endpoint,
    label: d.label,
    // The label "{Przeglądarka} · {System}" comes from describeUserAgent: phones and tablets are recognized by the
    // system name
    mobile: /· (iPhone|iPad|Android)$/.test(d.label),
    enabled: d.enabled,
    lastSeenAt: d.last_seen_at,
    createdAt: d.created_at,
  }));

  return (
    <NotificationsTab
      settings={{
        habits: settings?.habits_enabled ?? false,
        block: settings ? settings.before_block_min !== null : true,
        renewals: settings?.renewals_enabled ?? true,
        quiet: settings?.quiet_enabled ?? false,
        // Time columns come back as 'HH:MM:SS'
        quietFrom: settings?.quiet_from?.slice(0, 5) ?? "23:00",
        quietTo: settings?.quiet_to?.slice(0, 5) ?? "07:00",
        // No row = column defaults
        ...(Object.fromEntries(
          FLAG_KEYS.map((k) => [k, settings ? settings[`${k}_enabled`] : !["summary", "week", "renewed", "bedtime"].includes(k)]),
        ) as Record<(typeof FLAG_KEYS)[number], boolean>),
      }}
      devices={devices}
      devicesLoadError={!!devicesRes.error}
      habits={habits}
      timeZone={timeZone}
      desktop={isDesktopApp((await headers()).get("user-agent"))}
    />
  );
}

// The account plan is read once per request: the tab badge and the plan view share one read
const accountPlan = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user ? await loadPlan(supabase, user.id) : undefined;
});

const assistantEnabled = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user ? await loadAssistantEnabled(supabase, user.id) : false;
});

// Read separately, so navigation does not wait for the profile
async function TabsWithPlan({ active }: { active: SettingsTabSlug }) {
  await connection();
  const [plan, assistant] = await Promise.all([accountPlan(), assistantEnabled()]);
  return <SettingsTabs active={active} plan={plan} assistant={assistant} />;
}

async function Assistant() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const access = await loadEnabledAccess(supabase, user.id);
  if (!access) notFound();
  const [usage, history, recent, memories, { timezone, today, clock }] = await Promise.all([
    loadAssistantUsage(supabase),
    loadHistorySummary(supabase, user.id),
    loadRecentRows(supabase, user.id),
    loadMemories(supabase, user.id),
    loadTripProfile(supabase, user.id),
  ]);
  const offered = offeredModules(access.accountModules);
  return (
    <AssistantTab
      plan={access.plan}
      usage={usage}
      offered={offered}
      // An older version of the consent counts as none: the assistant reads nothing then
      allowed={hasConsent(access) ? offered.filter((key) => access.readModules.includes(key)) : null}
      changes={access.changeModules}
      web={access.webSearch}
      isOutdated={isOutdated(access)}
      recent={recent.map(toView)}
      clock={{ timezone, today, clock }}
      addressForm={access.addressForm}
      talk={{ habitReviewOn: access.habitReviewOn, returnsOn: access.returnsOn, memoryOn: access.memoryOn }}
      memories={memories}
      history={history}
    />
  );
}

async function PlanAndBilling() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const [plan, usage, assistant] = await Promise.all([accountPlan(), loadUsage(supabase, user.id), assistantEnabled()]);
  return <PlanView plan={plan ?? "free"} usage={usage} assistant={assistant} />;
}

async function Calendar() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const [{ data }, settings] = await Promise.all([
    supabase
      .from("categories")
      .select("id, name, color, position, is_system, hidden, blocks(count)")
      .eq("user_id", user.id)
      .order("position", { ascending: true }),
    loadCalendarSettings(supabase, user.id),
  ]);
  // The database counts the blocks, so PostgREST's 1000-row limit does not lower the number
  const categories = (data ?? []).map(({ blocks, ...category }) => ({ ...category, count: blocks[0]?.count ?? 0 }));
  const blockCounts = Object.fromEntries(categories.map((c) => [c.id, c.count]));
  return (
    <>
      <CalendarSettingsCard settings={settings} />
      <CategoriesCard categories={categories} blockCounts={blockCounts} />
    </>
  );
}

export default async function SettingsTabPage({
  params,
  searchParams,
}: {
  params: Promise<{ zakladka: string }>;
  searchParams: Promise<{ email?: string | string[] }>;
}) {
  const { zakladka: slug } = await params;
  const tab = SETTINGS_TABS.find((t) => t.slug === slug);
  if (!tab) notFound();

  const tabContent = { ogolne: General, plan: PlanAndBilling, kalendarz: Calendar, sejf: Vault, powiadomienia: Notifications, asystent: Assistant };
  return (
    <AutosaveProvider>
      <ModuleHeader title={tab.label} webParent="Ustawienia" webBefore={<AutosaveBadge />} />
      <div className="box-border flex w-full flex-col gap-6 px-7 pt-6 pb-10">
        <PageHeading
          label={
            <>
              01 · Ustawienia · <b>{tab.label}</b>
            </>
          }
          title="Ustawienia"
          after={tab.short}
          spaceBelow
        />
        <Suspense fallback={<SettingsTabs active={tab.slug} />}>
          <TabsWithPlan active={tab.slug} />
        </Suspense>
        <div className="flex min-w-0 flex-col">
          <Suspense fallback={null}>{tab.slug === "konto" ? <Account searchParams={searchParams} /> : createElement(tabContent[tab.slug])}</Suspense>
        </div>
      </div>
    </AutosaveProvider>
  );
}
