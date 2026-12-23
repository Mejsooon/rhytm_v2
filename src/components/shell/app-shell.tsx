import * as React from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { AskProvider } from "@/features/assistant/ask/ask-provider";
import { loadPages } from "@/features/pages/load-pages";
import { getAvatarUrl } from "@/features/profile/avatar-url";
import { CommandMenu } from "@/features/search/command-menu";
import { VaultProvider } from "@/features/vault/vault-provider";
import { DesktopNotifications } from "@/features/notifications/desktop-notifications";
import { createClient } from "@/lib/supabase/server";
import { AppSidebar } from "./app-sidebar";
import { DesktopCommands } from "./desktop-commands";
import { SECTIONS_COOKIE } from "./sidebar-section";
import { loadSidebar } from "./load-sidebar";
import { SidebarStateProvider } from "./sidebar-state";
import { NewPageHost } from "./new-page-host";
import { OfflineBar } from "./offline-bar";
import { QuickAddHost } from "./quick-add-host";
import { LimitDialog } from "@/features/plan/limit-dialog";
import { loadPlan } from "@/features/plan/load-plan";
import { loadModules } from "@/features/modules/load-modules";
import { ModuleGate } from "@/features/modules/module-menu";
import { HealthGate, HealthProvider } from "@/features/health/health-gate";

// The data depends on cookies, so with cacheComponents this component must be inside Suspense.
async function Shell({
  children,
  requireUser,
}: {
  children: React.ReactNode;
  requireUser: boolean;
}) {
  // Reading the Supabase session uses Date.now(); wait for the request so that Next does not treat it as prerendering
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    // Guests see the 404 page too, but without the shell
    if (requireUser) redirect("/logowanie");
    return <main className="flex min-w-0 flex-1 flex-col">{children}</main>;
  }

  const { data: withDeletionDate, error: profileError } = await supabase
    .from("profiles")
    .select("display_name, avatar_path, deletion_requested_at, age_confirmed_at, health_consent")
    .eq("user_id", user.id)
    .maybeSingle();
  let profile: { display_name: string | null; avatar_path: string | null } | null =
    withDeletionDate;
  if (profileError?.code === "42703") {
    // Old database without the deletion_requested_at column
    const { data: oldProfile } = await supabase
      .from("profiles")
      .select("display_name, avatar_path")
      .eq("user_id", user.id)
      .maybeSingle();
    profile = oldProfile;
  }
  // An account marked for deletion must not enter the app. The proxy guards regular requests, but a redirect from a
  // Server Action (after signing in or setting a new password) renders the page without it
  if (withDeletionDate?.deletion_requested_at) redirect("/konto-usuniete");
  // The same for the screen with the age and the consent
  if (withDeletionDate?.age_confirmed_at === null) redirect("/zanim-zaczniesz");
  const healthConsent = withDeletionDate?.health_consent !== false;

  const email = user.email ?? "";
  const displayName =
    profile?.display_name?.trim() || email.split("@")[0] || "Konto";

  // All at once, so the content does not wait for a chain of sidebar reads
  const [avatarUrl, pages, plan, modules, sidebar] = await Promise.all([
    getAvatarUrl(supabase, profile?.avatar_path),
    // Also creates the pages chosen in onboarding
    loadPages(),
    loadPlan(supabase, user.id),
    loadModules(supabase, user.id),
    // The counts are an extra: an unexpected error must not take down the whole app
    loadSidebar(supabase, user.id).catch(() => ({ counts: {}, pinned: [], habits: null, today: undefined, assistant: false })),
  ]);
  // Read on the server so that a collapsed sidebar does not flash after a reload
  const cookieStore = await cookies();
  const collapsed = cookieStore.get("rhytm_sidebar")?.value === "collapsed";
  const closed = cookieStore.get(SECTIONS_COOKIE)?.value.split(".") ?? [];
  const screens = (
    <>
      <AppSidebar
        user={{ displayName, email, avatarUrl }}
        pages={pages}
        plan={plan}
        modules={modules}
        counts={sidebar.counts}
        pinned={sidebar.pinned}
        habits={sidebar.habits}
        today={sidebar.today}
        assistant={sidebar.assistant}
        closedSections={closed}
      />
      <main id="tresc" tabIndex={-1} className="flex min-w-0 flex-1 flex-col outline-none bg-[#fafafa]">
        <OfflineBar />
        <ModuleGate modules={modules}>
          <HealthGate>{children}</HealthGate>
        </ModuleGate>
      </main>
    </>
  );

  return (
    <HealthProvider value={healthConsent}>
      <VaultProvider>
        <SidebarStateProvider initialCollapsed={collapsed}>
          {/* WCAG 2.4.1: skips the sidebar, visible only with keyboard focus */}
          <a
            href="#tresc"
            className="sr-only rounded-md bg-primary text-sm font-medium text-primary-foreground no-underline focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[200] focus:px-3 focus:py-2"
          >
            Przejdź do treści
          </a>
          {sidebar.assistant ? <AskProvider>{screens}</AskProvider> : screens}
          <CommandMenu modules={modules} />
          <QuickAddHost />
          <DesktopCommands />
          <DesktopNotifications />
          <NewPageHost />
          <LimitDialog />
        </SidebarStateProvider>
      </VaultProvider>
    </HealthProvider>
  );
}

export function AppShell({
  children,
  requireUser = true,
}: {
  children: React.ReactNode;
  requireUser?: boolean;
}) {
  return (
    <div className="flex min-h-dvh flex-1 bg-white text-foreground">
      <React.Suspense
        fallback={
          // Keeps the layout still while loading; data-sidebar comes from the script in the layout and narrows the
          // skeleton to the 56 px rail
          <div
            data-testid="sidebar-skeleton"
            className="w-[240px] flex-none border-r border-border-soft bg-white block [html[data-sidebar=collapsed]_&]:w-14 [html[data-sidebar=collapsed]_&]:bg-panel"
          />
        }
      >
        <Shell requireUser={requireUser}>{children}</Shell>
      </React.Suspense>
    </div>
  );
}
