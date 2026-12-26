// The only source of the names in the web app. Files that cannot import it (public/sw.js, supabase/templates,
// supabase/config.toml) repeat them.
export const APP_NAME = "Humaday";
export const COMPANY_NAME = "Humaday Labs";

// The database still puts the former name into the title of habit reminders (claim_due_notifications)
export const currentTitle = (title: string) => (title === "rhytm" ? APP_NAME : title);
