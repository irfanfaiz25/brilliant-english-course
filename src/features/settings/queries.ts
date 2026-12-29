import "server-only";

import { eq } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";
import type { z } from "zod";

import { cacheTags } from "@/config/cache-tags";
import { db } from "@/db/client";
import { settings } from "@/db/schema";
import { getSettingMedia } from "@/features/media/queries";
import { toImageRef } from "@/features/media/service";
import type { Locale } from "@/i18n/routing";
import type { ImageRef } from "@/lib/schemas";

import { bundledPagePhotos, contactSettingsDefaults, pagePhotosDefaults } from "./defaults";
import type { SettingKey } from "./keys";
import {
  contactSettingsSchema,
  pagePhotosSchema,
  type ContactSettings,
  type PagePhotos,
  type PagePhotoSlot,
} from "./schema";
import { parseSetting } from "./service";

/** The stored JSON of one setting (cached; only the key is part of the cache key). */
async function getStoredSetting(key: SettingKey): Promise<unknown> {
  "use cache";
  cacheTag(cacheTags.settings);
  cacheLife("hours");
  const [row] = await db
    .select({ value: settings.value })
    .from(settings)
    .where(eq(settings.key, key));
  return row?.value ?? null;
}

/**
 * A setting's value validated by `schema`, or `fallback` when no admin has saved it yet or the
 * stored document no longer matches the schema. Other domains read their settings through this
 * (e.g. the partnership package).
 */
export async function readSetting<T>(
  key: SettingKey,
  schema: z.ZodType<T>,
  fallback: T,
): Promise<T> {
  return parseSetting(key, await getStoredSetting(key), schema, fallback);
}

/** Head-office contact details: the saved `contact` setting or the code defaults. */
export async function getContactSettings(): Promise<ContactSettings> {
  return readSetting("contact", contactSettingsSchema, contactSettingsDefaults);
}

/** The `pagePhotos` setting as stored: picked photo ids, or empty ones. */
export async function getPagePhotoSettings(): Promise<PagePhotos> {
  return readSetting("pagePhotos", pagePhotosSchema, pagePhotosDefaults);
}

/** `alt` is `null` for a bundled photo: the section describes it from its own messages. */
export type PagePhoto = Omit<ImageRef, "alt"> & { alt: string | null };

/** The photo to show in each place: the picked one while it is in the library, else the bundled. */
export async function getPagePhotos(locale: Locale): Promise<Record<PagePhotoSlot, PagePhoto>> {
  const { homeHero, partnershipHero, partnerPanel } = await getPagePhotoSettings();
  const media = await getSettingMedia(
    [homeHero.imageId, partnershipHero.imageId, partnerPanel.imageId].filter(Boolean),
  );
  const photo = (slot: PagePhotoSlot, imageId: string, alt = ""): PagePhoto => {
    const row = imageId ? media[imageId] : undefined;
    return row ? toImageRef(row, alt) : { ...bundledPagePhotos[slot], alt: null };
  };
  return {
    homeHero: photo("homeHero", homeHero.imageId, homeHero.alt[locale]),
    partnershipHero: photo("partnershipHero", partnershipHero.imageId),
    partnerPanel: photo("partnerPanel", partnerPanel.imageId),
  };
}
