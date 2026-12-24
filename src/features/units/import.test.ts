import { describe, expect, it } from "vitest";

import { buildImportUnits, importFileSchema } from "./import";

const record = {
  number: 190,
  name: "BEC Jatinangor",
  villageCode: "32.11.15.2001",
  address: "Desa Cikeruh, Kec. Jatinangor, Sumedang",
  managerName: "Ibu Contoh",
  whatsapp: "081200000001",
};

const build = (...records: object[]) => buildImportUnits(importFileSchema.parse(records));

describe("buildImportUnits", () => {
  it("keeps the unit's number in its code and leaves unknown details empty", () => {
    const { units, errors } = build(record);
    expect(errors).toEqual([]);
    expect(units[0]).toMatchObject({
      code: "BEC-JB-0190",
      slug: "jatinangor",
      status: "active",
      whatsapp: "6281200000001",
      latitude: null,
      openDays: [],
      levels: [],
    });
  });

  it("lists every bad row, including repeated codes and slugs", () => {
    const { errors } = build(record, record, { ...record, number: 191, whatsapp: "123" });
    expect(errors).toEqual([
      "#190 BEC Jatinangor: code BEC-JB-0190 appears twice",
      "#190 BEC Jatinangor: slug 32.11/jatinangor appears twice",
      "#191 BEC Jatinangor: whatsapp whatsappInvalid",
    ]);
  });

  it("refuses unknown columns", () => {
    expect(importFileSchema.safeParse([{ ...record, fee: 1 }]).success).toBe(false);
  });
});
