"use server";

import { revalidatePath } from "next/cache";
import * as webpush from "web-push";
import { z } from "zod";

import { APP_NAME } from "@/lib/brand";
import { createClient } from "@/lib/supabase/server";
import { isPhoneToken, sendToPhones } from "./expo-push";
import { FLAG_KEYS, type FlagColumn } from "./kinds";

const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";

// TimePicker offers minutes in steps of 5
const fiveMinuteTime = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5][05]$/, "Nieprawidłowa godzina.");

const settingsSchema = z
  .object({
    habits_enabled: z.boolean(),
    before_block_min: z.literal(5).nullable(),
    renewals_enabled: z.boolean(),
    quiet_enabled: z.boolean(),
    quiet_from: fiveMinuteTime,
    quiet_to: fiveMinuteTime,
    ...(Object.fromEntries(FLAG_KEYS.map((k) => [`${k}_enabled`, z.boolean()])) as Record<FlagColumn, z.ZodBoolean>),
  })
  .partial()
  .strict()
  // Delivery treats equal hours as quiet hours turned off, so saving them would silently do nothing
  .refine(
    (p) =>
      p.quiet_from === undefined ||
      p.quiet_to === undefined ||
      p.quiet_from !== p.quiet_to,
    "Początek i koniec cichej nocy muszą się różnić.",
  );

export async function saveNotificationSettings(
  patch: Partial<
    { habits_enabled: boolean; before_block_min: 5 | null; renewals_enabled: boolean; quiet_enabled: boolean; quiet_from: string; quiet_to: string } & Record<FlagColumn, boolean>
  >,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const parsed = settingsSchema.safeParse(patch);
  if (!parsed.success) {
    const equalHours = parsed.error.issues.find((i) => i.code === "custom");
    return { ok: false, message: equalHours?.message ?? SAVE_ERROR };
  }
  if (Object.keys(parsed.data).length === 0)
    return { ok: false, message: SAVE_ERROR };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sesja wygasła. Zaloguj się ponownie." };

  const { error } = await supabase
    .from("notification_settings")
    .upsert({ user_id: user.id, ...parsed.data }, { onConflict: "user_id" });
  if (error) return { ok: false, message: SAVE_ERROR };

  revalidatePath("/ustawienia/powiadomienia");
  return { ok: true };
}

const reminderSchema = z.object({
  habitId: z.uuid(),
  remindAt: fiveMinuteTime.nullable(),
});

export async function setHabitReminder(
  habitId: string,
  remindAt: string | null,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const parsed = reminderSchema.safeParse({ habitId, remindAt });
  if (!parsed.success) return { ok: false, message: SAVE_ERROR };

  const supabase = await createClient();
  // RLS limits the update to the user's own habits
  const { data, error } = await supabase
    .from("habits")
    .update({ remind_at: parsed.data.remindAt })
    .eq("id", parsed.data.habitId)
    .select("id");
  if (error) return { ok: false, message: SAVE_ERROR };
  if (!data || data.length === 0)
    return { ok: false, message: "Nie znaleziono nawyku." };

  revalidatePath("/nawyki");
  revalidatePath("/nawyki/[id]", "page");
  revalidatePath("/ustawienia/powiadomienia");
  return { ok: true };
}

export async function sendTestPush(): Promise<
  { ok: true; sent: number } | { ok: false; message: string }
> {
  const vapidSubject = process.env.VAPID_SUBJECT;
  const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY;
  if (!vapidSubject || !vapidPublicKey || !vapidPrivateKey) {
    return { ok: false, message: "Push nie jest jeszcze skonfigurowany." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("push_subscriptions")
    .select("endpoint, p256dh, auth")
    .eq("enabled", true);
  if (error) {
    return {
      ok: false,
      message: "Nie udało się wysłać testowego powiadomienia. Spróbuj ponownie.",
    };
  }
  const devices = data ?? [];
  if (devices.length === 0) {
    return {
      ok: false,
      message: "Włącz push i co najmniej jedno urządzenie, żeby wysłać test.",
    };
  }

  // At most one test per 30 s. The marker is set atomically before sending, so a parallel click finds no row to update.
  // A database trigger replaces the value with now(), so a client cannot move it back.
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false, message: "Sesja wygasła. Zaloguj się ponownie." };
  }
  const { error: rowError } = await supabase
    .from("notification_settings")
    .upsert({ user_id: user.id }, { onConflict: "user_id", ignoreDuplicates: true });
  const cutoff = new Date(Date.now() - 30_000).toISOString();
  const { data: limit, error: limitError } = await supabase
    .from("notification_settings")
    .update({ last_test_push_at: new Date().toISOString() })
    .eq("user_id", user.id)
    .or(`last_test_push_at.is.null,last_test_push_at.lt.${cutoff}`)
    .select("user_id");
  if (rowError || limitError) {
    return {
      ok: false,
      message: "Nie udało się wysłać testowego powiadomienia. Spróbuj ponownie.",
    };
  }
  if (!limit || limit.length === 0) {
    return { ok: false, message: "Spróbuj ponownie za chwilę." };
  }

  webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
  const payload = JSON.stringify({
    title: APP_NAME,
    body: "Powiadomienia działają ✓",
    tag: "test",
    url: "/ustawienia/powiadomienia",
  });
  const browsers = devices.filter(({ endpoint }) => !isPhoneToken(endpoint));
  const toPhones = sendToPhones(
    devices.filter(({ endpoint }) => isPhoneToken(endpoint)).map(({ endpoint }) => ({ endpoint, kind: "test", title: APP_NAME, body: "Powiadomienia działają ✓", tag: "test", url: "/ustawienia/powiadomienia" })),
  );
  const results = await Promise.allSettled(
    browsers.map((device) =>
      webpush.sendNotification(
        { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
        payload,
        { TTL: 3600, timeout: 10000 },
      ),
    ),
  );

  const phones = await toPhones;
  let sent = phones.sent;
  const expired = phones.expired;
  results.forEach((result, i) => {
    if (result.status === "fulfilled") {
      sent += 1;
      return;
    }
    // 404/410: the subscription expired or was revoked in the browser
    const statusCode = (result.reason as { statusCode?: number })?.statusCode;
    if (statusCode === 404 || statusCode === 410) {
      expired.push(browsers[i].endpoint);
    }
  });

  if (expired.length > 0) {
    // A failed delete does not change the test result: the next cron delivery removes the device
    await supabase.from("push_subscriptions").delete().in("endpoint", expired);
    revalidatePath("/ustawienia/powiadomienia");
  }

  if (sent === 0) {
    return {
      ok: false,
      message:
        expired.length === devices.length
          ? "Urządzenia przestały przyjmować powiadomienia. Włącz push ponownie na tym urządzeniu."
          : "Nie udało się wysłać testowego powiadomienia. Spróbuj ponownie.",
    };
  }
  return { ok: true, sent };
}
