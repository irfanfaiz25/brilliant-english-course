import { expect, test, type Page } from "@playwright/test";

import { e2eUsers, signIn } from "./auth-users";

/*
 * Phase 4a: settings and SEO. Saving changes shared data that other specs read, so the saving
 * tests run on the desktop project only, touch values no other spec asserts (the office address,
 * the unit directory title) and put the previous value back before they finish.
 */

async function signInTo(page: Page, path: string, email: string) {
  await page.goto(`/admin/masuk?next=${encodeURIComponent(path)}`);
  await signIn(page, email);
  await expect(page).toHaveURL(new RegExp(`${path}$`));
}

async function save(page: Page, form: ReturnType<Page["locator"]>) {
  await form.getByRole("button", { name: "Simpan perubahan" }).click();
  await expect(page.getByText("Perubahan tersimpan dan sudah tampil di situs.")).toBeVisible();
}

test.describe("admin settings", () => {
  test("validates contact details and publishes a saved address", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "saves shared data: desktop only");
    await signInTo(page, "/admin/pengaturan", e2eUsers(testInfo.project.name).admin.email);

    const contact = page.locator("form").first();
    const whatsapp = contact.getByLabel(/^Nomor WhatsApp/);
    const original = await whatsapp.inputValue();
    await whatsapp.fill("021-555");
    await contact.getByRole("button", { name: "Simpan perubahan" }).click();
    await expect(contact.getByText("Masukkan nomor HP Indonesia")).toBeVisible();
    await expect(whatsapp).toBeFocused();
    await whatsapp.fill(original);

    const address = contact.getByLabel(/^Alamat/);
    const previous = await address.inputValue();
    const e2eAddress = `Jl. Uji E2E No. ${Date.now() % 1000}, Kab. Bogor`;
    // Clear first and check the result: a fill racing hydration used to prepend to the old value.
    await address.clear();
    await address.fill(e2eAddress);
    await expect(address).toHaveValue(e2eAddress);
    await save(page, contact);
    await expect(page.getByText(/Terakhir diubah .* oleh E2E Admin/).first()).toBeVisible();

    try {
      await page.goto("/kontak");
      await expect(page.getByRole("contentinfo")).toContainText(e2eAddress);
    } finally {
      await page.goto("/admin/pengaturan");
      await page.waitForLoadState("networkidle");
      const restore = page
        .locator("form")
        .first()
        .getByLabel(/^Alamat/);
      await restore.clear();
      await restore.fill(previous);
      await expect(restore).toHaveValue(previous);
      await save(page, page.locator("form").first());
    }
  });

  test("replaces the home photo and returns to the built-in one", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "saves shared data: desktop only");
    await signInTo(page, "/admin/pengaturan", e2eUsers(testInfo.project.name).admin.email);
    await page.waitForLoadState("networkidle");

    const panel = page.getByRole("region", { name: "Foto halaman" });
    const home = panel.getByRole("group", { name: "Foto utama Beranda" });
    await expect(home.getByText("Foto bawaan situs.")).toBeVisible();
    await home.getByRole("button", { name: "Ganti gambar" }).click();
    const dialog = page.getByRole("dialog", { name: "Pustaka media" });
    await dialog.getByRole("radio", { name: /level-secondary/ }).click();
    await dialog.getByRole("button", { name: "Pakai gambar ini" }).click();
    const alt = `Foto uji ${Date.now() % 10000}`;
    await home.getByLabel("Deskripsi foto (Bahasa Indonesia)").fill(alt);
    await save(page, panel);

    try {
      await page.goto("/");
      const photo = page.getByRole("img", { name: alt });
      await expect(photo).toBeVisible();
      await expect(photo).toHaveAttribute("src", /level-secondary/);
      // The library knows the photo is in use now.
      await page.goto("/admin/media?q=level-secondary");
      await page.getByRole("link", { name: /level-secondary/ }).click();
      await expect(page.getByRole("link", { name: /Foto halaman/ })).toBeVisible();
    } finally {
      await page.goto("/admin/pengaturan");
      await page.waitForLoadState("networkidle");
      await home.getByRole("button", { name: "Pakai foto bawaan" }).click();
      await expect(home.getByLabel(/^Deskripsi foto/)).toHaveCount(0);
      await save(page, panel);
    }
    await page.goto("/");
    await expect(page.getByRole("img", { name: /Anak perempuan tersenyum/ })).toBeVisible();
  });

  test("overrides a page title and falls back when cleared", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "saves shared data: desktop only");
    await signInTo(page, "/admin/seo", e2eUsers(testInfo.project.name).admin.email);

    const edit = async () => {
      await page.getByRole("button", { name: "Ubah SEO halaman Daftar Unit" }).click();
      return page.getByRole("dialog", { name: "SEO · Daftar Unit" });
    };

    let sheet = await edit();
    const title = sheet.getByRole("group", { name: "Bahasa Indonesia" }).getByLabel("Judul");
    await title.fill("Direktori Unit Uji E2E");
    await expect(sheet.getByText("Direktori Unit Uji E2E · BEC")).toBeVisible();
    await save(page, sheet);
    await expect(sheet).toBeHidden();

    try {
      await page.goto("/unit");
      await expect(page).toHaveTitle("Direktori Unit Uji E2E · BEC");
      await page.goto("/en/units");
      // Overrides are per locale: the English page keeps its own title.
      await expect(page).toHaveTitle("BEC Units by Area · BEC");
    } finally {
      await page.goto("/admin/seo");
      sheet = await edit();
      await sheet.getByRole("group", { name: "Bahasa Indonesia" }).getByLabel("Judul").fill("");
      await save(page, sheet);
    }
    await page.goto("/unit");
    await expect(page).toHaveTitle(/Daftar Unit BEC per Wilayah/);
  });

  test("lets an editor manage SEO texts but not indexing or settings", async ({
    page,
  }, testInfo) => {
    await signInTo(page, "/admin/seo", e2eUsers(testInfo.project.name).editor.email);
    await page.getByRole("button", { name: "Ubah SEO halaman Beranda" }).click();
    const sheet = page.getByRole("dialog", { name: "SEO · Beranda" });
    await expect(sheet.getByRole("checkbox", { name: /noindex/ })).toBeDisabled();
    await expect(sheet.getByText("Hanya super admin yang bisa mengubah")).toBeVisible();
    await page.keyboard.press("Escape");

    await page.goto("/admin/pengaturan");
    await expect(page.getByRole("heading", { name: "Halaman tidak ditemukan" })).toBeVisible();
  });
});
