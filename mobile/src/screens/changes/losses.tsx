import { useEffect } from "react";

import { useToast } from "~/components/toast";
import { onLoss } from "~/data/changes";

import { describeLosses } from "./describe";

export function Losses() {
  const toast = useToast();
  useEffect(() => onLoss((losses) => toast(describeLosses(losses))), [toast]);
  return null;
}
