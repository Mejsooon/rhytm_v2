import type { Metadata } from "next";

import { EditorPage } from "@/features/phone/editor-page";

export const metadata: Metadata = { title: "Edytor — rhytm", robots: { index: false } };

export default function PhoneEditorPage() {
  return <EditorPage />;
}
