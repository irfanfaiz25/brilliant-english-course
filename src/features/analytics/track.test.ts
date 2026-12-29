import { beforeEach, describe, expect, it, vi } from "vitest";

import { buildWhatsAppShareUrl, buildWhatsAppUrl } from "@/lib/whatsapp";

const publicEnv = vi.hoisted(() => ({ NEXT_PUBLIC_GA_ID: "G-TEST123" as string | undefined }));
vi.mock("@/lib/public-env", () => ({ publicEnv }));

const load = async (id: string | undefined) => {
  publicEnv.NEXT_PUBLIC_GA_ID = id;
  vi.resetModules();
  return import("./track");
};

describe("analytics", () => {
  beforeEach(() => vi.stubGlobal("window", {}));

  it("queues events for gtag.js", async () => {
    const { trackEvent } = await load("G-TEST123");
    trackEvent("generate_lead", { form: "partner" });
    expect(window.dataLayer?.map((entry) => [...(entry as IArguments)])).toEqual([
      ["event", "generate_lead", { form: "partner" }],
    ]);
  });

  it("does nothing without a measurement ID", async () => {
    const { trackEvent } = await load(undefined);
    trackEvent("whatsapp_click", { area: "header" });
    expect(window.dataLayer).toBeUndefined();
  });

  it("keeps only campaign parameters of an address", async () => {
    const { measuredLocation } = await load("G-TEST123");
    expect(
      measuredLocation("https://x.test/cek-unit?q=Rina&utm_source=ig&wilayah=33.09&gclid=1#peta"),
    ).toBe("https://x.test/cek-unit?utm_source=ig&gclid=1");
  });

  it("counts a page once until the visitor moves on", async () => {
    const { trackPageView } = await load("G-TEST123");
    const visit = (pathname: string) => {
      vi.stubGlobal("window", {
        dataLayer: window.dataLayer,
        location: { pathname, href: `https://x.test${pathname}` },
      });
      trackPageView();
    };
    ["/unit", "/unit", "/blog", "/unit"].forEach(visit);
    const names = window.dataLayer?.map((entry) => (entry as IArguments)[1] as unknown);
    expect(names?.filter((name) => name === "page_view")).toHaveLength(3);
  });

  it("tells chats from share links", async () => {
    const { isWhatsAppChat } = await load("G-TEST123");
    expect(isWhatsAppChat(buildWhatsAppUrl("0812-0000-0000", "Halo"))).toBe(true);
    expect(isWhatsAppChat(buildWhatsAppShareUrl("Halo"))).toBe(false);
    expect(isWhatsAppChat("https://example.com/")).toBe(false);
  });
});
