import type { Metadata } from "next";

import { CaptchaPage } from "@/features/phone/captcha-page";
import { APP_NAME } from "@/lib/brand";

export const metadata: Metadata = { title: `Sprawdzenie — ${APP_NAME}`, robots: { index: false } };

export default function PhoneCaptchaPage() {
  return <CaptchaPage />;
}
