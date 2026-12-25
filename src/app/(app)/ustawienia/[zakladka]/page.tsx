import { cache, createElement, Suspense } from "react";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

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
import { loadAccountSettings, loadCategorySettings, loadGeneralSettings, loadNotificationSettings } from "@/features/settings/load-settings";
import { ExportCard } from "@/features/settings/export-card";
import { GoalsCard } from "@/features/settings/goals-card";
import { HealthCard } from "@/features/health/health-card";
import { SportCard } from "@/features/settings/sport-card";
import { PasswordCard } from "@/features/settings/password-card";
import { ProfileCard } from "@/features/settings/profile-card";
import { SessionsCard } from "@/features/settings/sessions-card";
import { VaultCard } from "@/features/settings/vault-card";
import { loadTrash } from "@/features/pages/actions";
import { AutosaveBadge, AutosaveProvider } from "@/features/settings/autosave";
import { BTN_S, Row, Section } from "@/features/settings/section";
import { daysLeft, leftLabel, trashItems } from "@/features/settings/trash-model";
import { plPlural } from "@/features/sport/model";
import {
  SETTINGS_TABS,
  SettingsTabs,
  type SettingsTabSlug,
} from "@/features/settings/settings-tabs";
import { loadTripProfile } from "@/features/travel/load-travel";
import { NotificationsTab } from "@/features/notifications/notifications-card";
import { describeUserAgent, isDesktopApp } from "@/lib/user-agent";
import { timezoneOptions } from "@/lib/time/timezones";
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

  const { hasHealth, clock, currency, avatarUrl, weightKg, profile, goals, food, sports, run, sportKinds } = await loadGeneralSettings(supabase, user.id);
  // Numbers of the last cards: sport is hidden without the health consent, "Aplikacja" is only in the desktop app
  const desktop = isDesktopApp((await headers()).get("user-agent"));
  const next = hasHealth ? 6 : 5;
  const trash = await loadTrash();
  const trashed = trash.ok ? trashItems(trash, { symbol: "", clock }) : [];
  return (
    <>
      <ProfileCard
        userId={user.id}
        avatarUrl={avatarUrl}
        saved={profile}
        // A saved zone outside the 6 basic ones is also on the list
        timezones={timezoneOptions(new Date(), profile.tz)}
      />
      <GoalsCard
        weightKg={weightKg}
        saved={goals}
        food={food}
      />
      {hasHealth && <SportCard saved={sports} run={run} kinds={sportKinds} />}
      <AppearanceCard clock={clock} currency={currency} />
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

  const { email, newEmail, hasPassword, hasGoogle, sessions, sessionsLoadError, health, timeZone } = await loadAccountSettings(supabase, user.id);
  const currentDevice = describeUserAgent((await headers()).get("user-agent"));

  return (
    <>
      <AccountCard
        email={email}
        newEmail={newEmail}
        hasPassword={hasPassword}
        hasGoogle={hasGoogle}
        emailConfirmed={emailConfirmed}
      />
      <PasswordCard hasPassword={hasPassword} email={email} />
      <SessionsCard
        sessions={sessions}
        loadError={sessionsLoadError}
        currentLabel={currentDevice.label}
        currentMobile={currentDevice.mobile}
        timeZone={timeZone}
      />
      <ExportCard userId={user.id} />
      {health && <HealthCard consent={health.consent} decidedAt={health.decidedAt} waiting={health.isWaiting} timeZone={timeZone} />}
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

  const { settings, devices, devicesLoadError, habits, timeZone } = await loadNotificationSettings(supabase, user.id);
  return (
    <NotificationsTab
      settings={settings}
      devices={devices}
      devicesLoadError={devicesLoadError}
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

  const [categories, settings] = await Promise.all([loadCategorySettings(supabase, user.id), loadCalendarSettings(supabase, user.id)]);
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
