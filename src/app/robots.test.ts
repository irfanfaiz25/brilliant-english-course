import { describe, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({ SITE_INDEXING: false }));
vi.mock("@/lib/env", () => ({ env }));
vi.mock("@/lib/public-env", () => ({
  publicEnv: { NEXT_PUBLIC_SITE_URL: "https://bec.test" },
}));

const { default: robots } = await import("./robots");

describe("robots.txt", () => {
  it("closes the whole site until launch", () => {
    env.SITE_INDEXING = false;
    expect(robots().rules).toEqual({ userAgent: "*", disallow: "/" });
    expect(robots().sitemap).toBeUndefined();
  });

  it("opens the public site and keeps the staff area and API closed after launch", () => {
    env.SITE_INDEXING = true;
    expect(robots().rules).toEqual({
      userAgent: "*",
      allow: "/",
      disallow: ["/admin", "/api/"],
    });
    expect(robots().sitemap).toBe("https://bec.test/sitemap.xml");
  });
});
