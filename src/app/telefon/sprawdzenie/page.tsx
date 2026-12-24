import type { Metadata } from "next";

import { CaptchaPage } from "@/features/phone/captcha-page";

export const metadata: Metadata = { title: "Sprawdzenie — rhytm", robots: { index: false } };

export default function PhoneCaptchaPage() {
  return <CaptchaPage />;
}
