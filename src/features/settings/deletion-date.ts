// When the account is deleted for good: pg_cron (daily at 03:41 UTC) removes accounts whose request is older than 30
// days, so the account disappears on the first run after 30 days. Returns a timestamp (ms) or null for an invalid
// request date. Shared by the restore screen and the panel of the /konto-usuniete page.
export const DAY_MS = 24 * 60 * 60 * 1000;

export function deletionDate(requestedAt: string): number | null {
  const requested = new Date(requestedAt).getTime();
  if (Number.isNaN(requested)) return null;
  const limit = new Date(requested + 30 * DAY_MS);
  const deletion = Date.UTC(
    limit.getUTCFullYear(),
    limit.getUTCMonth(),
    limit.getUTCDate(),
    3,
    41,
  );
  return deletion <= limit.getTime() ? deletion + DAY_MS : deletion;
}
