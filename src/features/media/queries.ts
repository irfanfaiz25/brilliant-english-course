import "server-only";

import { inArray } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";

import { cacheTags } from "@/config/cache-tags";
import { db } from "@/db/client";
import { mediaAssets } from "@/db/schema";

import type { MediaRow } from "./service";

/** Library rows by id for photos picked in settings, cached with the settings that name them. */
export async function getSettingMedia(ids: readonly string[]): Promise<Record<string, MediaRow>> {
  "use cache";
  cacheTag(cacheTags.settings);
  cacheLife("hours");
  if (ids.length === 0) return {};
  const rows = await db
    .select({
      id: mediaAssets.id,
      key: mediaAssets.key,
      width: mediaAssets.width,
      height: mediaAssets.height,
    })
    .from(mediaAssets)
    .where(inArray(mediaAssets.id, [...ids]));
  return Object.fromEntries(rows.map(({ id, ...row }) => [id, row]));
}
