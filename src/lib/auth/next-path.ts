// Next renders the target of a Server Action redirect in the same request, without the proxy, so the restore screen of
// an account marked for deletion must be chosen here already.
export function pathAfterLogin(
  profile: {
    onboarded_at: string | null;
    deletion_requested_at?: string | null;
    // null = the account has not passed the screen with the age and the consent yet
    age_confirmed_at?: string | null;
  } | null,
): "/dzis" | "/onboarding" | "/konto-usuniete" | "/zanim-zaczniesz" {
  if (profile?.deletion_requested_at) return "/konto-usuniete";
  if (profile?.age_confirmed_at === null) return "/zanim-zaczniesz";
  return profile?.onboarded_at ? "/dzis" : "/onboarding";
}
