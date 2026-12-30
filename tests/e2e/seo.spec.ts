import { expect, test } from "@playwright/test";

/* ADR-052: the sitemap and the addresses of the old WordPress site. */

test("sitemap lists only pages that open, in both languages", async ({ request, baseURL }) => {
  test.slow();
  const response = await request.get("/sitemap.xml");
  expect(response.ok()).toBe(true);
  const xml = await response.text();
  const paths = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(
    (match) => new URL(match[1] ?? "").pathname,
  );
  expect(paths).toEqual(expect.arrayContaining(["/", "/en", "/kemitraan", "/en/partnership"]));
  expect(paths.some((path) => path.startsWith("/unit/"))).toBe(true);
  expect(paths.some((path) => path.startsWith("/en/units/"))).toBe(true);
  expect(paths.some((path) => path.startsWith("/blog/"))).toBe(true);
  expect(paths.filter((path) => path.startsWith("/admin"))).toEqual([]);
  expect(new Set(paths).size).toBe(paths.length);

  for (const path of paths) {
    const page = await request.get(path, { maxRedirects: 0 });
    expect(page.status(), path).toBe(200);
    // The sitemap and the page agree on its address (a missing post or unit has no canonical).
    const canonical = (await page.text()).match(/<link rel="canonical" href="([^"]+)"/)?.[1];
    expect(new URL(canonical ?? "/missing-canonical", baseURL).pathname, path).toBe(path);
  }
});

test("a shared link shows a preview image", async ({ request, baseURL }) => {
  for (const path of ["/", "/en/partnership"]) {
    const html = await (await request.get(path)).text();
    const image = html.match(/<meta property="og:image" content="([^"]+)"/)?.[1];
    const preview = await request.get(new URL(image ?? "/missing-image", baseURL).pathname);
    expect(preview.headers()["content-type"], path).toBe("image/jpeg");
  }
});

test("old WordPress addresses lead to their new page", async ({ request }) => {
  const moved = {
    "/kemitraan-bec/": "/kemitraan",
    "/kontak-kami/": "/kontak",
    "/daftar-mitra-bec/": "/unit",
    "/daftar-mitra-bec-course/": "/unit",
    "/formulir-bergabung-2/": "/kemitraan",
    "/blog/": "/blog",
  };
  for (const [from, to] of Object.entries(moved)) {
    const response = await request.get(from);
    expect(response.status(), from).toBe(200);
    expect(new URL(response.url()).pathname, from).toBe(to);
  }
  const form = await request.get("/formulir-bergabung-2", { maxRedirects: 0 });
  expect(form.status()).toBe(308);
  expect(form.headers().location).toMatch(/\/kemitraan#daftar$/);
});
