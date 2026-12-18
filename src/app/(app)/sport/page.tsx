import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { ModuleHeader } from "@/components/shell/module-header";
import { loadSport } from "@/features/sport/load-sport";
import { isRunKm, parseKm, RUN_KIND_LABEL, type RunKind } from "@/features/sport/model";
import { SportView } from "@/features/sport/sport-view";
import { createClient } from "@/lib/supabase/server";

type Query = Promise<{
  miesiac?: string;
  wybrany?: string;
  nowy?: string;
  data?: string;
  godzina?: string;
  bieg?: string;
  usun?: string;
  plan?: string;
  od?: string;
  do?: string;
  rodzaj?: string;
  km?: string;
  szablon?: string;
  trening?: string;
}>;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

async function Sport({ searchParams }: { searchParams: Query }) {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const query = await searchParams;
  // A new run from the main calendar (`/sport?nowy=bieg&data=…`) carries no `miesiac`, so it comes from the date
  const newDate =
    query.data && DATE.test(query.data) ? query.data : null;
  const month =
    query.miesiac ??
    (query.nowy === "bieg" && newDate ? newDate.slice(0, 7) : "");
  // For an invalid, too distant or missing `miesiac` the loader shows the current month
  const data = await loadSport(supabase, user.id, month);

  const runId = query.bieg ?? null;
  // `?nowy=bieg&data&godzina`: a missing or invalid value → null, the view takes today and now
  const newRun =
    !runId && query.nowy === "bieg"
      ? {
          date: newDate,
          start:
            query.godzina && TIME.test(query.godzina)
              ? query.godzina
              : null,
        }
      : null;

  // `?nowy=silownia&data=YYYY-MM-DD&godzina=HH:MM` (from the main calendar) opens a gym entry. A missing or invalid
  // date or time → null: today, and without a time the workout has just ended.
  const newGym =
    query.nowy === "silownia"
      ? {
          date:
            query.data && /^\d{4}-\d{2}-\d{2}$/.test(query.data)
              ? query.data
              : null,
          start:
            query.godzina &&
            /^([01]\d|2[0-3]):[0-5]\d$/.test(query.godzina)
              ? query.godzina
              : null,
        }
      : null;

  // `?plan=YYYY-MM-DD&od&do&szablon&trening`: back from the template editor to the plan dialog; with `&rodzaj&km` it is
  // "Zaplanuj ten bieg" from the Today screen
  const runKind =
    query.rodzaj && Object.hasOwn(RUN_KIND_LABEL, query.rodzaj) ? (query.rodzaj as RunKind) : null;
  const validTime = (time?: string) => (time && TIME.test(time) ? time : undefined);
  const planBack =
    query.plan && DATE.test(query.plan)
      ? {
          date: query.plan,
          start: validTime(query.od),
          end: validTime(query.do),
          templateId: query.szablon,
          itemKey: query.trening ?? null,
          run: runKind
            ? { runKind, distanceText: isRunKm(parseKm(query.km ?? "")) ? query.km : undefined }
            : undefined,
        }
      : null;

  return (
    <SportView
      data={data}
      selectedKey={query.wybrany ?? null}
      newGym={newGym}
      runId={runId}
      newRun={newRun}
      deleteKey={query.usun ?? null}
      planBack={planBack}
    />
  );
}

export default function SportPage({
  searchParams,
}: {
  searchParams: Query;
}) {
  return (
    <Suspense fallback={<ModuleHeader title="Sport" />}>
      <Sport searchParams={searchParams} />
    </Suspense>
  );
}
