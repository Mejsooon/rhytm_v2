// Signing in and registration for the phone app (mobile/), before it has a token. The proxy has already checked the
// version of the app.
import { PHONE_ACCOUNT_FUNCTIONS } from "@/features/phone/account-functions";
import { handleAccount } from "@/features/phone/handle";

export const maxDuration = 60;

export const POST = (request: Request) => handleAccount(request, PHONE_ACCOUNT_FUNCTIONS);
