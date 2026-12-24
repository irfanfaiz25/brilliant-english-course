import { z } from "zod";

import { provinceAbbreviations, unitSlugFromName } from "./codes";
import { unitFormSchema, type UnitForm } from "./schema";

/*
 * Bulk import of existing partner units (ADR-048): the number each unit already has becomes its
 * code, and whatever the partner list does not say (map pin, schedule, programs) stays empty.
 */

/** One row of the import file (JSON). Unknown keys are refused, so a typo cannot drop a column. */
export const importRecordSchema = z.strictObject({
  number: z.number().int().min(1).max(9999),
  name: z.string(),
  courseName: z.string().default(""),
  villageCode: z.string(),
  address: z.string(),
  managerName: z.string(),
  whatsapp: z.string(),
  /** `YYYY-MM-DD`, or "" when unknown. */
  openedAt: z.string().default(""),
});

export const importFileSchema = z.array(importRecordSchema).min(1);

export type ImportRecord = z.infer<typeof importRecordSchema>;

export type ImportUnit = UnitForm & { code: string };

/**
 * Turns the file into units that pass the same rules as the admin form. Every problem is
 * collected, so one run lists all rows to fix; `units` is only complete when `errors` is empty.
 */
export function buildImportUnits(records: readonly ImportRecord[]) {
  const units: ImportUnit[] = [];
  const errors: string[] = [];
  const codes = new Set<string>();
  const slugs = new Set<string>();

  for (const record of records) {
    const label = `#${record.number} ${record.name}`;
    const parsed = unitFormSchema.safeParse({
      name: record.name,
      courseName: record.courseName,
      slug: unitSlugFromName(record.name.replace(/^\s*bec\s+/i, "")),
      status: "active",
      enrollment: "open",
      villageCode: record.villageCode,
      address: record.address,
      latitude: null,
      longitude: null,
      managerName: record.managerName,
      whatsapp: record.whatsapp,
      openDays: [],
      opensAt: "",
      closesAt: "",
      levels: [],
      classIds: [],
      studentsCount: 0,
      openedAt: record.openedAt,
    });
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        errors.push(`${label}: ${issue.path.join(".")} ${issue.message}`);
      }
      continue;
    }

    const abbreviation = provinceAbbreviations[parsed.data.villageCode.slice(0, 2)];
    if (!abbreviation) {
      errors.push(`${label}: unknown province in village code ${parsed.data.villageCode}`);
      continue;
    }
    const code = `BEC-${abbreviation}-${String(record.number).padStart(4, "0")}`;
    const slugKey = `${parsed.data.villageCode.slice(0, 5)}/${parsed.data.slug}`;
    if (codes.has(code)) errors.push(`${label}: code ${code} appears twice`);
    if (slugs.has(slugKey)) errors.push(`${label}: slug ${slugKey} appears twice`);
    codes.add(code);
    slugs.add(slugKey);
    units.push({ ...parsed.data, code });
  }

  return { units, errors };
}
