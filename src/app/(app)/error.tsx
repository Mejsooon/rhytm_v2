"use client";

import { ServerError } from "@/components/errors/server-error";

export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  return <ServerError error={error} retry={retry} />;
}
