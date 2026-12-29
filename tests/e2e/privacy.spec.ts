import { expect, test } from "@playwright/test";

/* ADR-054: the privacy policy is reachable from every page; analytics needs a measurement ID. */

test("footer leads to the privacy policy in both languages", async ({ page }) => {
  for (const [home, path, heading] of [
    ["/", "/kebijakan-privasi", "Kebijakan Privasi"],
    ["/en", "/en/privacy-policy", "Privacy Policy"],
  ] as const) {
    await page.goto(home);
    await page.getByRole("contentinfo").getByRole("link", { name: heading }).click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
  }
});

test("no analytics is loaded without a measurement ID", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("load");
  await expect(page.locator("script[src*='googletagmanager']")).toHaveCount(0);
  expect(await page.evaluate(() => "dataLayer" in window)).toBe(false);
});
