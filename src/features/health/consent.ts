// Consent to health data (profiles.health_consent). The database hides the data without it; the app hides the entry points.

// Grows with every change of what the consent text promises
import { APP_NAME } from "@/lib/brand";

export const HEALTH_CONSENT_VERSION = 1;

export const CONSENT_TEXT =
  `Zgadzam się, żeby ${APP_NAME} zapisywał i pokazywał moje dane o zdrowiu: sen, treningi, posiłki, wagę i wzrost.`;

// Screens closed without the consent. Sleep is a part of /nawyki, so that screen closes only its own section
export const isHealthHref = (href: string) => /^\/(sport|odzywianie)(?=[/?]|$)/.test(href) || href === "/nawyki?nowy=sen";
