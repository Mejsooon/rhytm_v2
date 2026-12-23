import { expect, test as base, type BrowserContext, type Page } from "@playwright/test";

// React keeps streamed HTML in <div hidden id="S:…"> and removes it up to about 300 ms after the load event. If the
// client renders the same part first, every element is in the DOM twice, so strict locators fail at random.
async function waitForStreamedHtml(page: Page): Promise<void> {
  await expect(page.locator('div[hidden][id^="S:"]'), "Streamed HTML is still in the page").toHaveCount(0, { timeout: 10_000 });
}

// The `context` fixture has this already; a context from `browser.newContext()` needs the call
export function settleNavigations(context: BrowserContext): void {
  context.on("page", (page) => {
    const goto = page.goto.bind(page);
    const reload = page.reload.bind(page);
    page.goto = async (...args) => {
      const response = await goto(...args);
      await waitForStreamedHtml(page);
      return response;
    };
    page.reload = async (...args) => {
      const response = await reload(...args);
      await waitForStreamedHtml(page);
      return response;
    };
  });
}

export const test = base.extend({
  context: async ({ context }, provide) => {
    settleNavigations(context);
    // Every test also checks that the Content-Security-Policy (next.config.ts) blocks nothing the app needs
    const blocked: string[] = [];
    context.on("console", (message) => {
      if (message.text().startsWith("CSP blocked")) blocked.push(message.text());
    });
    await context.addInitScript(() => {
      // Only our page: the Turnstile frame has its own policy
      if (window.top !== window) return;
      document.addEventListener("securitypolicyviolation", (e) => console.error(`CSP blocked ${e.effectiveDirective} ${e.blockedURI}`));
    });
    await provide(context);
    expect(blocked).toEqual([]);
  },
});

export { expect };
