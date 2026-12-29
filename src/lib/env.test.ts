import { describe, expect, it, vi } from "vitest";

vi.stubEnv("DATABASE_URL", "postgres://user:pass@localhost:5432/db");
vi.stubEnv("BETTER_AUTH_SECRET", "test-secret-that-is-at-least-32-characters");

const { parseServerEnv } = await import("./env");

describe("parseServerEnv", () => {
  const valid = {
    DATABASE_URL: "postgres://user:pass@localhost:5432/db",
    BETTER_AUTH_SECRET: "test-secret-that-is-at-least-32-characters",
  };

  it("applies defaults", () => {
    expect(parseServerEnv(valid)).toMatchObject({ NODE_ENV: "development", DATABASE_POOL_MAX: 10 });
  });

  it("coerces numeric values", () => {
    expect(parseServerEnv({ ...valid, DATABASE_POOL_MAX: "5" }).DATABASE_POOL_MAX).toBe(5);
  });

  it("parses boolean flags from strings", () => {
    expect(parseServerEnv({ ...valid, ENABLE_DESIGN_PREVIEW: "true" }).ENABLE_DESIGN_PREVIEW).toBe(
      true,
    );
    expect(parseServerEnv({ ...valid, ENABLE_DESIGN_PREVIEW: "false" }).ENABLE_DESIGN_PREVIEW).toBe(
      false,
    );
    expect(parseServerEnv(valid).ENABLE_DESIGN_PREVIEW).toBeUndefined();
  });

  it("keeps the site closed to search engines unless indexing is turned on", () => {
    expect(parseServerEnv(valid).SITE_INDEXING).toBe(false);
    expect(parseServerEnv({ ...valid, SITE_INDEXING: "true" }).SITE_INDEXING).toBe(true);
    expect(() => parseServerEnv({ ...valid, SITE_INDEXING: "maybe" })).toThrow(/SITE_INDEXING/);
  });

  it("is production by default and never lets staging be indexed", () => {
    expect(parseServerEnv(valid).APP_ENV).toBe("production");
    expect(parseServerEnv({ ...valid, APP_ENV: "staging" }).APP_ENV).toBe("staging");
    expect(() => parseServerEnv({ ...valid, APP_ENV: "staging", SITE_INDEXING: "true" })).toThrow(
      /SITE_INDEXING/,
    );
    expect(() => parseServerEnv({ ...valid, APP_ENV: "test" })).toThrow(/APP_ENV/);
  });

  it("rejects a missing or non-postgres DATABASE_URL", () => {
    expect(() => parseServerEnv({})).toThrow(/DATABASE_URL/);
    expect(() => parseServerEnv({ ...valid, DATABASE_URL: "mysql://localhost/db" })).toThrow(
      /DATABASE_URL/,
    );
  });

  it("requires a long auth secret", () => {
    expect(() => parseServerEnv({ ...valid, BETTER_AUTH_SECRET: undefined })).toThrow(
      /BETTER_AUTH_SECRET/,
    );
    expect(() => parseServerEnv({ ...valid, BETTER_AUTH_SECRET: "short" })).toThrow(
      /BETTER_AUTH_SECRET/,
    );
  });

  it("takes R2 as a set of four with the bucket's public URL", () => {
    const r2 = {
      R2_ACCOUNT_ID: "account",
      R2_ACCESS_KEY_ID: "key",
      R2_SECRET_ACCESS_KEY: "secret",
      R2_BUCKET: "bec-media",
    };
    expect(parseServerEnv({ ...valid, R2_BUCKET: "" }).R2_BUCKET).toBeUndefined();
    expect(() => parseServerEnv({ ...valid, R2_BUCKET: "bec-media" })).toThrow(/R2_ACCOUNT_ID/);
    expect(() => parseServerEnv({ ...valid, ...r2 })).toThrow(/NEXT_PUBLIC_MEDIA_URL/);
    expect(
      parseServerEnv({ ...valid, ...r2, NEXT_PUBLIC_MEDIA_URL: "https://media.example.com" })
        .R2_BUCKET,
    ).toBe("bec-media");
  });
});
