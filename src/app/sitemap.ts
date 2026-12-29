import type { MetadataRoute } from "next";

import { getPostSummaries } from "@/features/blog/queries";
import { getIndexablePages } from "@/features/seo/pages";
import { buildSitemap } from "@/features/seo/sitemap";
import { directoryPaths } from "@/features/units/directory";
import { getUnitDirectory } from "@/features/units/queries";
import { routing } from "@/i18n/routing";

/**
 * sitemap.xml (ADR-052), from the same cached queries as the pages it lists: publishing a post or
 * changing a unit in admin refreshes it too. `robots.ts` announces it once the site is indexable.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [pages, directory, posts] = await Promise.all([
    getIndexablePages(),
    getUnitDirectory(),
    // Every post is written in the default language; its `slugs` name the other ones.
    getPostSummaries(routing.defaultLocale),
  ]);
  return buildSitemap({ pages, unitPaths: directoryPaths(directory), posts });
}
