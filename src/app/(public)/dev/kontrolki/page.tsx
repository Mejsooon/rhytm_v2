import { notFound } from "next/navigation";

import { ControlsDemo } from "./controls-demo";

// Controls preview, outside production only
export default function ControlsPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <ControlsDemo />;
}
