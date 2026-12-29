import type { MetadataRoute } from "next";

import { routing, type Locale, type StaticPathname } from "@/i18n/routing";
import { absoluteUrl } from "@/lib/seo/absolute-url";
import { localizedAlternates } from "@/lib/seo/alternates";

type Href = Parameters<typeof localizedAlternates>[0];

export type SitemapContent = {
  /** Static pages with the locales an admin has not marked `noindex`. */
  pages: readonly { href: StaticPathname; locales: readonly Locale[] }[];
  /** URL segments under `/unit`: provinces, regencies and units (`directoryPaths()`). */
  unitPaths: readonly string[][];
  /** Published posts: the slug per written language and the dates shown on the post. */
  posts: readonly {
    slugs: Partial<Record<Locale, string>>;
    publishedAt: string;
    updatedAt?: string;
  }[];
};

/**
 * Sitemap entries of the public site: one per page and language, each listing its other languages
 * exactly like the page's own hreflang tags. A language a page does not exist in (a post without
 * English) or that is `noindex` is left out. Only posts have a `lastModified`: other pages have no
 * date that says when their content changed, and a wrong one makes search engines ignore them all.
 */
export function buildSitemap({ pages, unitPaths, posts }: SitemapContent): MetadataRoute.Sitemap {
  return [
    ...pages.flatMap(({ href, locales }) =>
      entries((locale) => (locales.includes(locale) ? href : null)),
    ),
    ...unitPaths.flatMap((path) => entries({ pathname: "/unit/[...path]", params: { path } })),
    ...posts.flatMap(({ slugs, publishedAt, updatedAt }) =>
      entries(
        (locale) => {
          const slug = slugs[locale];
          return slug ? { pathname: "/blog/[slug]", params: { slug } } : null;
        },
        { lastModified: updatedAt ?? publishedAt },
      ),
    ),
  ];
}

function entries(
  href: Href,
  extra: Pick<MetadataRoute.Sitemap[number], "lastModified"> = {},
): MetadataRoute.Sitemap {
  return routing.locales.flatMap((locale) => {
    const { canonical, languages } = localizedAlternates(href, locale);
    if (typeof canonical !== "string") return [];
    return [
      {
        url: absoluteUrl(canonical),
        ...extra,
        alternates: {
          languages: Object.fromEntries(
            Object.entries(languages ?? {}).map(([language, path]) => [
              language,
              absoluteUrl(String(path)),
            ]),
          ),
        },
      },
    ];
  });
}
