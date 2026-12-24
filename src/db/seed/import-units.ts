/**
 * Adds existing partner units from a JSON file (ADR-048, `docs/DEPLOY.md`). The file holds
 * personal data: keep it outside the repository.
 *
 *   pnpm db:import-units <file.json>            # checks everything, writes nothing
 *   pnpm db:import-units <file.json> --confirm  # adds the units, in one transaction
 *
 * Only adds: a unit whose code already exists is skipped, so running it twice is safe.
 */
import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";

import nextEnv from "@next/env";
import { eq, inArray, isNull, sql } from "drizzle-orm";

nextEnv.loadEnvConfig(process.cwd());

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { confirm: { type: "boolean", default: false } },
  });
  const [file] = positionals;
  if (!file) throw new Error("Usage: pnpm db:import-units <file.json> [--confirm]");

  // Imported after the env is loaded: these modules validate it on import.
  const [{ db, closeDb }, schema, importer, quota, quotaSchema, quotaDefaults, audit] =
    await Promise.all([
      import("@/db/client"),
      import("@/db/schema"),
      import("@/features/units/import"),
      import("@/features/quota/service"),
      import("@/features/quota/schema"),
      import("@/features/quota/defaults"),
      import("@/lib/audit"),
    ]);

  try {
    const records = importer.importFileSchema.parse(JSON.parse(await readFile(file, "utf8")));
    const { units, errors } = importer.buildImportUnits(records);
    if (errors.length > 0) throw new Error(`Fix these rows first:\n${errors.join("\n")}`);

    const added = await db.transaction(async (tx) => {
      // The same lock as the admin's "add unit", so codes and quota cannot race with it.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('units:code'))`);

      const existing = await tx
        .select({
          code: schema.units.code,
          slug: schema.units.slug,
          villageCode: schema.units.villageCode,
          deletedAt: schema.units.deletedAt,
        })
        .from(schema.units);
      const taken = new Set(existing.map((unit) => unit.code));
      const fresh = units.filter((unit) => !taken.has(unit.code));
      const skipped = units.length - fresh.length;
      if (skipped > 0) console.log(`Skipping ${skipped} unit(s) whose code already exists.`);

      const problems: string[] = [];
      const villages = [...new Set(fresh.map((unit) => unit.villageCode))];
      const known = villages.length
        ? await tx
            .select({ code: schema.regions.code })
            .from(schema.regions)
            .where(inArray(schema.regions.code, villages))
        : [];
      const [setting] = await tx
        .select({ value: schema.settings.value })
        .from(schema.settings)
        .where(eq(schema.settings.key, "quota"));
      const rules = quotaSchema.quotaRulesSchema.parse(
        setting?.value ?? quotaDefaults.quotaRulesDefaults,
      );

      for (const village of villages) {
        if (!known.some((row) => row.code === village)) {
          problems.push(`Unknown village code ${village}`);
          continue;
        }
        const usage = await quota.villageUsage(tx, village);
        const incoming = fresh.filter((unit) => unit.villageCode === village);
        const { remaining } = quota.quotaFromCounts(
          village,
          usage.activeUnits,
          usage.reserved,
          rules,
        );
        if (incoming.length > remaining) {
          problems.push(
            `Village ${village} has ${remaining} slot(s) left: ${incoming.map((u) => u.code).join(", ")}`,
          );
        }
      }
      const live = await tx
        .select({ slug: schema.units.slug, villageCode: schema.units.villageCode })
        .from(schema.units)
        .where(isNull(schema.units.deletedAt));
      for (const unit of fresh) {
        const clash = live.some(
          (other) =>
            other.slug === unit.slug &&
            other.villageCode.slice(0, 5) === unit.villageCode.slice(0, 5),
        );
        if (clash)
          problems.push(`${unit.code}: slug "${unit.slug}" is already used in its regency`);
      }
      if (problems.length > 0) throw new Error(problems.join("\n"));

      if (!values.confirm) return fresh;
      for (const { code, levels, classIds: _classIds, openedAt, ...unit } of fresh) {
        const [row] = await tx
          .insert(schema.units)
          .values({
            ...unit,
            code,
            opensAt: null,
            closesAt: null,
            openedAt: openedAt || null,
          })
          .returning({ id: schema.units.id });
        if (!row) throw new Error(`Unit ${code} was not inserted`);
        await audit.writeAuditLog(tx, {
          actorId: null,
          action: "unit.create",
          entityType: "unit",
          entityId: row.id,
          changes: { after: { code, ...unit, levels, openedAt }, source: "import" },
        });
      }
      return fresh;
    });

    for (const unit of added) console.log(`${unit.code}  ${unit.name}`);
    console.log(
      values.confirm
        ? `Added ${added.length} unit(s).`
        : `${added.length} unit(s) ready. Run again with --confirm to add them.`,
    );
  } finally {
    await closeDb();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
