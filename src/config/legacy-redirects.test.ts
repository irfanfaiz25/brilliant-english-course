import { describe, expect, it } from "vitest";

import { routing } from "@/i18n/routing";

import { legacyPaths, legacyRedirects } from "./legacy-redirects";

describe("legacyRedirects", () => {
  it("sends every old page straight to a page that exists", () => {
    for (const { source, destination } of legacyRedirects) {
      const [path = ""] = destination.split("#");
      expect(Object.keys(routing.pathnames)).toContain(path);
      // One hop: no destination is itself an old address.
      expect(Object.keys(legacyPaths)).not.toContain(path);
      expect(Object.keys(routing.pathnames)).not.toContain(source);
    }
  });

  it("is permanent, so search engines move their ranking", () => {
    expect(legacyRedirects.every((redirect) => redirect.permanent)).toBe(true);
  });
});
