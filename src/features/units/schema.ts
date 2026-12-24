import { z } from "zod";

import { enrollmentStatuses, unitStatuses } from "@/config/enums";
import { limits } from "@/config/limits";
import { levelSlugSchema, type LevelBadge } from "@/features/programs/schema";
import { regionCodeSchema, villageCodeField } from "@/features/regions/schema";
import { integerField, textField, timeField, whatsappField } from "@/lib/form-schemas";
import { slugSchemaPattern } from "@/lib/slug";

/** Network-wide numbers shown on the site; always computed from data, never typed in (AGENTS.md § 4). */
export const networkStatsSchema = z.object({
  activeUnits: z.number().int().nonnegative(),
  cities: z.number().int().nonnegative(),
  students: z.number().int().nonnegative(),
});

export type NetworkStats = z.infer<typeof networkStatsSchema>;

/** Whether a unit is taking new students. */
export { enrollmentStatuses };
export type EnrollmentStatus = (typeof enrollmentStatuses)[number];

const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

/** What the public site needs to show a unit card. */
export const unitSummarySchema = z.object({
  code: z.string().regex(/^BEC-[A-Z]{2}-\d{4}$/),
  /** URL segment of the unit page, unique within its regency (admin-editable from Phase 4c). */
  slug: z.string().regex(slugSchemaPattern),
  name: z.string().min(1),
  /** The partner's own course name; absent when it has none. */
  courseName: z.string().optional(),
  address: z.string().min(1),
  district: z.string().min(1),
  regency: z.string().min(1),
  /** Kemendagri village code; the region filter matches any ancestor of it. */
  villageCode: regionCodeSchema,
  /** Absent when the unit has no map pin yet. */
  location: z
    .object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) })
    .optional(),
  manager: z.string().min(1),
  whatsapp: z.string().min(8),
  /** ISO weekdays the unit is open (1 = Monday … 7 = Sunday). */
  /** Empty, with no times, while the schedule is unknown. */
  openDays: z.array(z.number().int().min(1).max(7)),
  opensAt: timeSchema.optional(),
  closesAt: timeSchema.optional(),
  /** Empty while the unit's programs are unknown. */
  levels: z.array(levelSlugSchema),
  /** Levels the unit opens only partly → the class ids it opens there (ADR-040). */
  someClasses: z.record(levelSlugSchema, z.array(z.uuid())).optional(),
  enrollment: z.enum(enrollmentStatuses),
});

export type UnitSummary = z.infer<typeof unitSummarySchema>;

/** A level in the unit form with the classes a unit may open. */
export type UnitLevelOption = LevelBadge & {
  classes: { id: string; name: string; grades: string }[];
};

/*
 * Admin form (Phase 4c). The unit code is assigned once when the unit is created; the slug
 * defaults to the name and must be unique within the unit's regency (checked by the service).
 * Messages are codes (`lib/form-schemas`).
 */

/** Where a unit is in its life: only `active` units appear on the site and count for quota. */
export { unitStatuses };
export type UnitStatus = (typeof unitStatuses)[number];

const U = limits.units;

const coordinate = (range: { min: number; max: number }, code: string) =>
  z.number("numberRequired").min(range.min, code).max(range.max, code).nullable();

export const unitFormSchema = z
  .object({
    name: textField(3, U.nameMax),
    courseName: z.string().trim().max(U.nameMax, `tooLong:${U.nameMax}`),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .min(1, "required")
      .max(U.slugMax, `tooLong:${U.slugMax}`)
      .regex(slugSchemaPattern, "slugInvalid"),
    status: z.enum(unitStatuses),
    enrollment: z.enum(enrollmentStatuses),
    villageCode: villageCodeField,
    address: textField(10, U.addressMax),
    latitude: coordinate(U.latitude, "latitudeInvalid"),
    longitude: coordinate(U.longitude, "longitudeInvalid"),
    managerName: textField(3, U.managerMax),
    whatsapp: whatsappField,
    /* Schedule: days and both times, or nothing at all (checked below). */
    openDays: z
      .array(z.number().int().min(1).max(7))
      .refine((days) => new Set(days).size === days.length, "daysRequired"),
    opensAt: z.union([z.literal(""), timeField]),
    closesAt: z.union([z.literal(""), timeField]),
    levels: z.array(levelSlugSchema),
    /**
     * Classes the unit opens (ADR-040). Every class of a level = the whole level, including
     * classes added later; a subset = only those. Ids outside the chosen levels are ignored.
     */
    classIds: z.array(z.uuid()),
    studentsCount: integerField(0, U.studentsMax),
    /** `YYYY-MM-DD`, or "" when the opening date is not known yet. */
    openedAt: z.union([z.literal(""), z.iso.date("dateInvalid")]),
  })
  .superRefine((unit, ctx) => {
    const issue = (path: keyof typeof unit, message: string) =>
      ctx.addIssue({ code: "custom", path: [path], message });
    if ((unit.latitude === null) !== (unit.longitude === null)) {
      issue(unit.latitude === null ? "latitude" : "longitude", "coordinatesPair");
    }
    const { openDays, opensAt, closesAt } = unit;
    if (openDays.length === 0 && !opensAt && !closesAt) return;
    if (openDays.length === 0) issue("openDays", "daysRequired");
    if (!opensAt) issue("opensAt", "scheduleIncomplete");
    if (!closesAt) issue("closesAt", "scheduleIncomplete");
    if (opensAt && closesAt && closesAt <= opensAt) issue("closesAt", "closesBeforeOpens");
  });

export type UnitFormInput = z.input<typeof unitFormSchema>;
export type UnitForm = z.output<typeof unitFormSchema>;

export const unitUpdateSchema = unitFormSchema.and(z.object({ id: z.uuid() }));
/** A new unit, optionally created from a lead in the pipeline (which it then converts). */
export const unitCreateSchema = unitFormSchema.and(z.object({ leadId: z.uuid().optional() }));
export const unitIdSchema = z.object({ id: z.uuid() });
