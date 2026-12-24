import { useEffect } from "react";

import { useToast } from "~/components/toast";
import { onLoss } from "~/data/changes";

export function Losses() {
  const toast = useToast();
  useEffect(() => onLoss(({ title, reason }) => toast(`${title}: ${reason ?? "nie ma już tej pozycji, więc zmiana przepadła."}`)), [toast]);
  return null;
}
