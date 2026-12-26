import type { Metadata } from "next";

import { EditorPage } from "@/features/phone/editor-page";
import { APP_NAME } from "@/lib/brand";

export const metadata: Metadata = { title: `Edytor — ${APP_NAME}`, robots: { index: false } };

export default function PhoneEditorPage() {
  return <EditorPage />;
}
