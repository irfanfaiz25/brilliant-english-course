"use server";

import { cacheTags } from "@/config/cache-tags";
import { guardedAction } from "@/features/users/guarded-action";

import { contactSettingsSchema, pagePhotosSchema } from "./schema";
import { saveSetting } from "./service";

/** Head-office contact details shown in the header, footer, Kontak and WhatsApp links. */
export async function updateContactSettings(input: unknown) {
  return guardedAction({
    label: "settings",
    schema: contactSettingsSchema,
    input,
    permission: ["update", "settings"],
    tags: [cacheTags.settings],
    run: (value, user) => saveSetting("contact", value, user.id),
  });
}

/** Photos in fixed places of the home and Kemitraan pages (ADR-052). */
export async function updatePagePhotos(input: unknown) {
  return guardedAction({
    label: "settings",
    schema: pagePhotosSchema,
    input,
    permission: ["update", "settings"],
    tags: [cacheTags.settings],
    run: (value, user) => saveSetting("pagePhotos", value, user.id),
  });
}
