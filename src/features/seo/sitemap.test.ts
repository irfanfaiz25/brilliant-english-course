import { describe, expect, it, vi } from "vitest";

import { absoluteUrl } from "@/lib/seo/absolute-url";

import { buildSitemap } from "./sitemap";

vi.mock("@/lib/public-env", () => ({
  publicEnv: { NEXT_PUBLIC_SITE_URL: "https://bec.test" },
}));

const empty = { pages: [], unitPaths: [], posts: [] };

describe("buildSitemap", () => {
  it("lists a page once per language, each with all its languages", () => {
    const languages = {
      id: absoluteUrl("/kemitraan"),
      en: absoluteUrl("/en/partnership"),
      "x-default": absoluteUrl("/kemitraan"),
    };
    expect(
      buildSitemap({ ...empty, pages: [{ href: "/kemitraan", locales: ["id", "en"] }] }),
    ).toEqual([
      { url: languages.id, alternates: { languages } },
      { url: languages.en, alternates: { languages } },
    ]);
  });

  it("leaves out the languages marked noindex", () => {
    const page = { href: "/kontak" as const };
    expect(buildSitemap({ ...empty, pages: [{ ...page, locales: [] }] })).toEqual([]);
    const [only, ...rest] = buildSitemap({ ...empty, pages: [{ ...page, locales: ["id"] }] });
    expect(rest).toEqual([]);
    expect(only?.alternates?.languages).not.toHaveProperty("en");
  });

  it("lists areas and units under their localized path", () => {
    const urls = buildSitemap({
      ...empty,
      unitPaths: [["jawa-barat"], ["jawa-barat", "bogor", "bec-ciawi"]],
    }).map((entry) => entry.url);
    expect(urls).toEqual([
      absoluteUrl("/unit/jawa-barat"),
      absoluteUrl("/en/units/jawa-barat"),
      absoluteUrl("/unit/jawa-barat/bogor/bec-ciawi"),
      absoluteUrl("/en/units/jawa-barat/bogor/bec-ciawi"),
    ]);
  });

  it("uses each language's slug and the last change of a post", () => {
    const sitemap = buildSitemap({
      ...empty,
      posts: [
        {
          slugs: { id: "belajar", en: "learning" },
          publishedAt: "2026-12-01",
          updatedAt: "2026-12-05",
        },
        { slugs: { id: "hanya-indonesia" }, publishedAt: "2026-12-02" },
      ],
    });
    expect(sitemap.map(({ url, lastModified }) => [url, lastModified])).toEqual([
      [absoluteUrl("/blog/belajar"), "2026-12-05"],
      [absoluteUrl("/en/blog/learning"), "2026-12-05"],
      [absoluteUrl("/blog/hanya-indonesia"), "2026-12-02"],
    ]);
    expect(sitemap[2]?.alternates?.languages).not.toHaveProperty("en");
  });
});
