// Next renders the target of a Server Action redirect in the same request, without the proxy, so the restore screen of
// an account marked for deletion must be chosen here already.
export function pathAfterLogin(
  profile: {
    onboarded_at: string | null;
    deletion_requested_at?: string | null;
  } | null,
): "/dzis" | "/onboarding" | "/konto-usuniete" {
  if (profile?.deletion_requested_at) return "/konto-usuniete";
  return profile?.onboarded_at ? "/dzis" : "/onboarding";
}
