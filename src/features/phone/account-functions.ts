import "server-only";

import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

import { confirmSignupCode, registerAccount, sendAccountMail, signInRefusal } from "@/features/auth/account";
import { withoutEmailName } from "@/lib/auth/password-rules";
import { accountPasswordSchema, resetRequestSchema, signupCodeSchema } from "@/lib/auth/schemas";
import type { Database } from "@/types/database";
import type { PhoneAccountFunctions, PhoneSession } from "./contract";

export type PhoneAccountFunction<Args extends unknown[] = unknown[], Result = unknown> = {
  args: z.ZodType<Args>;
  run(args: Args, headers: Headers): Promise<Result>;
};

type AccountList = {
  [Name in keyof PhoneAccountFunctions]: PhoneAccountFunction<Parameters<PhoneAccountFunctions[Name]>, ReturnType<PhoneAccountFunctions[Name]>>;
};

const email = resetRequestSchema.shape.email;
const password = accountPasswordSchema.max(1000);
const captcha = z.string().min(1).max(4096);

// The session lives only in this client, for the time of one request, and leaves in the answer instead of cookies
function connect(headers: Headers) {
  const userAgent = headers.get("user-agent");
  return createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    // The name of the phone on the list of sessions
    global: { headers: { ...(userAgent && { "User-Agent": userAgent }) } },
  });
}

async function handOver(supabase: ReturnType<typeof connect>): Promise<PhoneSession> {
  const { session } = (await supabase.auth.getSession()).data;
  if (!session) throw new Error("No session after signing in");
  return { ok: true, accessToken: session.access_token, refreshToken: session.refresh_token };
}

// Open to everyone, with the rules of the web's forms. A new one needs a schema and an entry in contract.ts.
export const PHONE_ACCOUNT_FUNCTIONS: AccountList = {
  signIn: {
    args: z.tuple([z.strictObject({ email, password: z.string().min(1).max(1000), captcha })]),
    async run([input], headers) {
      const supabase = connect(headers);
      const { data, error } = await supabase.auth.signInWithPassword({ email: input.email, password: input.password, options: { captchaToken: input.captcha } });
      return error || !data.session ? { ok: false, reason: signInRefusal(error) } : handOver(supabase);
    },
  },
  signUp: {
    args: z.tuple([z.strictObject({ email, password, terms: z.literal(true), captcha }).refine((input) => withoutEmailName(input.password, input.email))]),
    async run([input], headers) {
      const reason = await registerAccount(connect(headers), input, input.captcha);
      return reason ? { ok: false, reason } : { ok: true };
    },
  },
  confirmCode: {
    args: z.tuple([z.strictObject({ ...signupCodeSchema.shape, password })]),
    async run([input], headers) {
      const supabase = connect(headers);
      const reason = await confirmSignupCode(supabase, input);
      return reason ? { ok: false, reason } : handOver(supabase);
    },
  },
  sendCode: {
    args: z.tuple([z.strictObject({ email, captcha })]),
    async run([input], headers) {
      const reason = await sendAccountMail(connect(headers), "signup", input.email, input.captcha);
      return reason ? { ok: false, reason } : { ok: true };
    },
  },
  sendReset: {
    args: z.tuple([z.strictObject({ email, captcha })]),
    async run([input], headers) {
      const reason = await sendAccountMail(connect(headers), "recovery", input.email, input.captcha);
      return reason ? { ok: false, reason } : { ok: true };
    },
  },
};
