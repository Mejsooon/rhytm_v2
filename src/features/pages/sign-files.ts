import { createClient } from "@/lib/supabase/client";

// Hour-long addresses of private files (path → address); a missing path = no such file. The bucket policy (user folder)
// does not sign other people's files. Straight from the browser instead of a Server Action: Next runs actions one by
// one, so a page full of images would hold up saves.
export async function signFiles(bucket: "page-images" | "page-icons", paths: string[]): Promise<Record<string, string>> {
  const { data, error } = await createClient().storage.from(bucket).createSignedUrls(paths, 3600);
  if (error) throw error;
  return Object.fromEntries(data.flatMap((x) => (x.path && x.signedUrl ? [[x.path, x.signedUrl]] : [])));
}
