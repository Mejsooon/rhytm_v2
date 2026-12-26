import type { Metadata } from "next";

import { MapPage } from "@/features/phone/map-page";
import { APP_NAME } from "@/lib/brand";

export const metadata: Metadata = { title: `Mapa — ${APP_NAME}`, robots: { index: false } };

export default function PhoneMapPage() {
  return <MapPage />;
}
