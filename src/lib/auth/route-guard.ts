// Called from the proxy. Returns the target path, or null to let the request through.

const ACCOUNT_SCREENS = ["/logowanie", "/rejestracja", "/reset-hasla"];
const PUBLIC_PATHS = [
  "/nowe-haslo",
  "/potwierdz",
  "/potwierdzono",
  "/link-wygasl",
  "/regulamin",
  "/prywatnosc",
  // Turnstile for the phone app
  "/telefon/sprawdzenie",
  // An empty map; the phone app gives it the places
  "/telefon/mapa",
  // An empty editor; the phone app gives it the text and saves it
  "/telefon/edytor",
];
// /api/cron/: pg_net from Supabase calls it without a session; the route checks the secret itself (Authorization:
// Bearer)
const PUBLIC_PREFIXES = ["/auth/", "/dev/", "/api/cron/"];
const ALWAYS_ALLOWED_PREFIXES = ["/icons/", "/_next/"];
// An account marked for deletion can only reach the restore screen and the data export
const ACCOUNT_DELETED = "/konto-usuniete";
const ALLOWED_WHILE_DELETING = [ACCOUNT_DELETED, "/api/eksport"];
// Every account confirms the age and answers about health data here once, before the app and onboarding
const START = "/zanim-zaczniesz";

export function resolveRoute(input: {
  pathname: string;
  isLoggedIn: boolean;
  // null = unknown (the profile query failed), then no redirects based on onboarding
  isOnboarded: boolean | null;
  // Date of the deletion request (none = an active account, or an old database without the column)
  deletionRequestedAt?: string | null;
  // The account has not passed the screen with the age and the consent yet
  needsStart?: boolean;
}): { redirect: string } | null {
  const { pathname, isLoggedIn, isOnboarded } = input;
  const deletionPending = isLoggedIn && input.deletionRequestedAt != null;
  const homeForUser = input.needsStart
    ? START
    : isOnboarded === false
      ? "/onboarding"
      : "/dzis";

  if (
    pathname === "/manifest.webmanifest" ||
    pathname === "/sw.js" ||
    ALWAYS_ALLOWED_PREFIXES.some((p) => pathname.startsWith(p))
  ) {
    return null;
  }

  if (
    PUBLIC_PATHS.includes(pathname) ||
    PUBLIC_PREFIXES.some((p) => pathname.startsWith(p)) ||
    pathname === "/auth" ||
    pathname === "/dev"
  ) {
    return null;
  }

  if (deletionPending) {
    return ALLOWED_WHILE_DELETING.includes(pathname)
      ? null
      : { redirect: ACCOUNT_DELETED };
  }

  if (pathname === ACCOUNT_DELETED) {
    return { redirect: isLoggedIn ? homeForUser : "/logowanie" };
  }

  if (ACCOUNT_SCREENS.includes(pathname)) {
    return isLoggedIn ? { redirect: homeForUser } : null;
  }

  if (pathname === "/") {
    return { redirect: isLoggedIn ? homeForUser : "/logowanie" };
  }

  if (!isLoggedIn) {
    return { redirect: "/logowanie" };
  }

  if (input.needsStart) {
    return pathname === START || pathname === "/api/eksport" ? null : { redirect: START };
  }

  if (pathname === START && isOnboarded !== null) {
    return { redirect: homeForUser };
  }

  // Onboarding state unknown: let through instead of bouncing the user between /dzis and /onboarding
  if (isOnboarded === null) {
    return null;
  }

  if (pathname === "/onboarding" || pathname.startsWith("/onboarding/")) {
    return isOnboarded ? { redirect: "/dzis" } : null;
  }

  return isOnboarded ? null : { redirect: "/onboarding" };
}
