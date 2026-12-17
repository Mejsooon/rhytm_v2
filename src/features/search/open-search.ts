// Opens the search dialog (command-menu.tsx) from anywhere
export const OPEN_SEARCH_EVENT = "rhytm:search";

// `scope`: a scope key of the dialog (such as "cal" for calendar blocks); everything without it
export function openSearch(scope?: string) {
  // The dialog confirms with preventDefault. Without it (a guest on the 404 page) go to /szukaj
  if (window.dispatchEvent(new CustomEvent(OPEN_SEARCH_EVENT, { cancelable: true, detail: { scope } }))) {
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- there is no router outside the shell
    window.location.assign("/szukaj");
  }
}
