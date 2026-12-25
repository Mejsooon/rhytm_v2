// The phone app signs its requests with a Supabase token instead of cookies. null = the web, which uses cookies.
export function bearerToken(authorization: string | null): string | null {
  return authorization?.match(/^Bearer +(\S+)$/i)?.[1] ?? null;
}
