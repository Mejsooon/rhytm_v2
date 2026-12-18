// The old Books and Projects pages: their rows are in the new modules, so the page appears nowhere and its address
// leads to the module
export const MOVED_PAGES: Record<string, string | undefined> = { books: "/nauka", projects: "/projekty" };
// An .or() filter without those pages. not.in alone would also drop pages without a template (null).
export const NOT_MOVED = "template_key.is.null,template_key.not.in.(books,projects)";
