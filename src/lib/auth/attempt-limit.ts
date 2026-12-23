import "server-only";

import { createClient } from "@supabase/supabase-js";
import { createHmac } from "node:crypto";
import { headers } from "next/headers";

import type { Database } from "@/types/database";

type Limit = { max: number; window: string };

// Below the Supabase limit of 30 per 5 minutes, which all visitors share because the requests come from our server
const VERIFICATIONS: Limit = { max: 10, window: "5 minutes" };
const EMAIL_CHANGES: Limit = { max: 5, window: "1 day" };
const EXPORTS: Limit = { max: 10, window: "1 hour" };
const LINK_TITLES: Limit = { max: 60, window: "1 hour" };

// Fail-open: without the secret key, on an old database or after an error the Supabase limits are still there
async function takeAttempt(key: string, limit: Limit): Promise<boolean> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secretKey) return true;
  try {
    const db = createClient<Database>(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await db.rpc("take_auth_attempt", { p_key: key, p_max: limit.max, p_window: limit.window });
    if (error) console.error("Attempt limit not checked", error.code);
    return data !== false;
  } catch (error) {
    console.error("Attempt limit not checked", (error as Error).name);
    return true;
  }
}

// Codes and links from e-mails, per visitor. x-real-ip is set by Vercel and a visitor cannot forge it there; without it
// (locally and in CI) there is no limit.
export async function takeVerification(): Promise<boolean> {
  const ip = (await headers()).get("x-real-ip");
  const secret = process.env.RECOVERY_COOKIE_SECRET;
  if (!ip || !secret) return true;
  return takeAttempt(`verify:${createHmac("sha256", secret).update(`ip:${ip}`).digest("base64url")}`, VERIFICATIONS);
}

export const takeEmailChange = (userId: string): Promise<boolean> => takeAttempt(`email:${userId}`, EMAIL_CHANGES);
export const takeExport = (userId: string): Promise<boolean> => takeAttempt(`export:${userId}`, EXPORTS);
export const takeLinkTitles = (userId: string): Promise<boolean> => takeAttempt(`links:${userId}`, LINK_TITLES);
