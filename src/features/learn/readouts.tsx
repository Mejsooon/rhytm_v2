"use client";

import { ModuleSwitch } from "@/features/money/readouts";

const VIEWS = [
  ["books", "Książki", "/nauka"],
  ["courses", "Kursy", "/nauka/kursy"],
] as const;

export function LearnSwitch({ active }: { active: "books" | "courses" }) {
  return <ModuleSwitch label="Widok modułu Nauka" items={VIEWS} active={active} />;
}
