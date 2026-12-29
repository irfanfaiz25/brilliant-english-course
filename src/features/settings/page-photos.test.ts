import { beforeEach, describe, expect, it, vi } from "vitest";

import { limits } from "@/config/limits";

import { bundledPagePhotos, pagePhotosDefaults } from "./defaults";
import { pagePhotosSchema, type PagePhotos } from "./schema";

const picked = "0b0f4c8e-3f5e-4c55-9b0e-6a1c1c1c1c1c";
const store = vi.hoisted(() => ({
  setting: null as unknown,
  media: {} as Record<string, unknown>,
}));

vi.mock("next/cache", () => ({ cacheLife: vi.fn(), cacheTag: vi.fn() }));
vi.mock("@/lib/audit", () => ({ writeAuditLog: vi.fn() }));
vi.mock("@/lib/public-env", () => ({ publicEnv: { NEXT_PUBLIC_MEDIA_URL: "https://media.test" } }));
vi.mock("@/features/media/queries", () => ({ getSettingMedia: async () => store.media }));
vi.mock("@/db/client", () => ({
  db: {
    select: () => ({
      from: () => ({ where: async () => (store.setting ? [{ value: store.setting }] : []) }),
    }),
  },
}));

const { getPagePhotos } = await import("./queries");

const withHome: PagePhotos = {
  ...pagePhotosDefaults,
  homeHero: { imageId: picked, alt: { id: "Kelas BEC", en: "" } },
};

describe("getPagePhotos", () => {
  beforeEach(() => {
    store.setting = null;
    store.media = {};
  });

  it("shows the bundled photos until an admin picks one", async () => {
    expect(await getPagePhotos("id")).toEqual({
      homeHero: { ...bundledPagePhotos.homeHero, alt: null },
      partnershipHero: { ...bundledPagePhotos.partnershipHero, alt: null },
      partnerPanel: { ...bundledPagePhotos.partnerPanel, alt: null },
    });
  });

  it("shows a picked photo with its own description, never the bundled one's", async () => {
    store.setting = withHome;
    store.media = { [picked]: { key: "a/b.webp", width: 10, height: 20 } };
    const photo = { src: "https://media.test/a/b.webp", width: 10, height: 20 };
    expect((await getPagePhotos("id")).homeHero).toEqual({ ...photo, alt: "Kelas BEC" });
    expect((await getPagePhotos("en")).homeHero).toEqual({ ...photo, alt: "" });
    expect((await getPagePhotos("id")).partnerPanel.src).toBe(bundledPagePhotos.partnerPanel.src);
  });

  it("falls back when the picked photo is no longer in the library", async () => {
    store.setting = withHome;
    expect((await getPagePhotos("id")).homeHero).toEqual({
      ...bundledPagePhotos.homeHero,
      alt: null,
    });
  });
});

describe("pagePhotosSchema", () => {
  it("accepts the defaults and refuses a broken id or a long description", () => {
    expect(pagePhotosSchema.safeParse(pagePhotosDefaults).success).toBe(true);
    expect(
      pagePhotosSchema.safeParse({ ...pagePhotosDefaults, partnerPanel: { imageId: "x" } }).success,
    ).toBe(false);
    const long = "a".repeat(limits.settings.photoAltMax + 1);
    expect(
      pagePhotosSchema.safeParse({
        ...pagePhotosDefaults,
        homeHero: { imageId: "", alt: { id: long, en: "" } },
      }).success,
    ).toBe(false);
  });
});
