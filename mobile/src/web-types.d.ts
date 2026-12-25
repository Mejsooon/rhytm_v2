// The contract with the server is typed by its functions, whose files use these two things from Next.js
declare module "server-only" {}

interface RequestInit {
  next?: { revalidate?: number | false; tags?: string[] };
}
