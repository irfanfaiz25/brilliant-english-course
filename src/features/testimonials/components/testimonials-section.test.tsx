import { describe, expect, it, vi } from "vitest";

import { TestimonialsSection } from "./testimonials-section";

vi.mock("next-intl/server", () => ({ getTranslations: async () => (key: string) => key }));

const copy = { overline: "Testimoni", title: "Kata mereka", lead: "Cerita orang tua." };

describe("TestimonialsSection", () => {
  it("leaves out the whole section, heading included, while there are no testimonials", async () => {
    expect(await TestimonialsSection({ ...copy, testimonials: [] })).toBeNull();
  });
});
