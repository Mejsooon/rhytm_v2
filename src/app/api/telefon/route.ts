// The phone app (mobile/) calls the web's functions here. The proxy has already checked the version of the app.
import { PHONE_FUNCTIONS } from "@/features/phone/functions";
import { handlePhone } from "@/features/phone/handle";

export const maxDuration = 60;

export const POST = (request: Request) => handlePhone(request, PHONE_FUNCTIONS);
