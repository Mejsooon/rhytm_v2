// From the page screen to the sidebar and page blocks: a new name, icon or star without fetching data again
export const PAGE_EVENT = "rhytm:page";
export type PageEventDetail = { id: string; title?: string; icon?: string; favorite?: boolean };

// The database of a block was not created (plan limit, error): the editor removes its block. detail = database id
export const DATABASE_FAILED = "rhytm:database-failed";
