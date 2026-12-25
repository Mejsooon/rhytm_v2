import type { Metadata } from "next";

import { MapPage } from "@/features/phone/map-page";

export const metadata: Metadata = { title: "Mapa — rhytm", robots: { index: false } };

export default function PhoneMapPage() {
  return <MapPage />;
}
