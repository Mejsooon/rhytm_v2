import { useRouter } from "expo-router";

import type { TodayBlock } from "@/features/today/status-model";

import { useToast } from "~/components/toast";

import { targetOf } from "./model";

const calendarAt = (day: string) => ({ pathname: "/kalendarz", params: { data: day, link: String(Date.now()) } }) as const;

// Opens what a notification is about
export function useOpenTarget() {
  const router = useRouter();
  const toast = useToast();
  return ({ url = "/dzis" }: { url?: string }, block: TodayBlock | null = null) => {
    const target = targetOf({ url }, block);
    if ("later" in target) return toast(`${target.later}: jeszcze nie działa w tej wersji aplikacji.`);
    if ("day" in target) return router.navigate(calendarAt(target.day));
    if ("conversation" in target) return router.navigate({ pathname: "/asystent", params: target.conversation ? { conversation: target.conversation } : { view: "list" } });
    if ("habitId" in target) return router.navigate({ pathname: "/nawyki/[id]", params: { id: target.habitId } });
    if ("workout" in target) return router.navigate({ pathname: "/moduly/sport", params: { workout: target.workout, link: String(Date.now()) } });
    if ("month" in target) return router.navigate({ pathname: "/moduly/pieniadze", params: { ...(target.month && { month: target.month }), link: String(Date.now()) } });
    if ("planWeek" in target) return router.dismissTo({ pathname: "/moduly/odzywianie/plan", params: { week: String(target.planWeek), link: String(Date.now()) } });
    router.dismissTo(target.path);
  };
}
