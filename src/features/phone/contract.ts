// The agreement between the server and the phone app (mobile/), imported by both. Installed apps are not updated all at
// once: functions and optional fields may be added, a breaking change gets a new name.
import type { ActionResult } from "@/lib/action-result";

export const PHONE_PATH = "/api/telefon";
export const VERSION_HEADER = "x-rhytm-version";

// How far the account is. Everything but the listed functions is closed until "active".
export type AccountStage = "start" | "onboarding" | "deleting" | "active";

export type RefusalCode = "session" | "start" | "onboarding" | "deleting" | "missing" | "arguments" | "version" | "unavailable" | "server";

export type PhoneFunctions = {
  accountState: () => { stage: AccountStage; deletionRequestedAt: string | null };
  confirmStart: (input: { isOldEnough: boolean; healthConsent: boolean }) => ActionResult;
};
