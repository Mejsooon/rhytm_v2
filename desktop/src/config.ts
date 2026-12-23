import { app } from "electron";

const PRODUCTION_URL = "https://rhytm-v2.vercel.app";

// The other address is only for development and tests; an installed app must not be redirected by the environment
export const APP_ORIGIN = new URL((!app.isPackaged && process.env.RHYTM_APP_URL) || PRODUCTION_URL).origin;
