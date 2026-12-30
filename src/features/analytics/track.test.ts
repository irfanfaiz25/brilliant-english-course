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

  it("leaves the first page to the tag and counts every later page once", async () => {
    const { startAnalytics, trackPageView } = await load("G-TEST123");
    const visit = (pathname: string) => {
      vi.stubGlobal("window", {
        dataLayer: window.dataLayer,
        document: { referrer: "" },
        location: { pathname, href: `https://x.test${pathname}` },
      });
      startAnalytics();
      trackPageView();
    };
    const count = (command: string, target: string) =>
      window.dataLayer?.filter((entry) => {
        const [name, value] = [...(entry as IArguments)] as unknown[];
        return name === command && value === target;
      }).length;

    ["/unit", "/unit"].forEach(visit);
    expect(count("config", "G-TEST123")).toBe(1);
    expect(count("event", "page_view")).toBe(0);

    ["/blog", "/blog", "/unit"].forEach(visit);
    expect(count("config", "G-TEST123")).toBe(1);
    expect(count("event", "page_view")).toBe(2);
  });

  it("sets consent and the cleaned addresses before the tag starts counting", async () => {
    const { startAnalytics } = await load("G-TEST123");
    vi.stubGlobal("window", {
      document: { referrer: "https://x.test/cek-unit?q=Rina" },
      location: { pathname: "/unit", href: "https://x.test/unit?q=Rina&utm_source=ig" },
    });
    startAnalytics();
    const commands = window.dataLayer?.map((entry) => [...(entry as IArguments)] as unknown[]);
    expect(commands?.map(([name]) => name)).toEqual(["consent", "set", "js", "config"]);
    expect(commands?.[1]).toEqual([
      "set",
      {
        page_location: "https://x.test/unit?utm_source=ig",
        page_referrer: "https://x.test/cek-unit",
      },
    ]);
  });

  it("tells chats from share links", async () => {
    const { isWhatsAppChat } = await load("G-TEST123");
    expect(isWhatsAppChat(buildWhatsAppUrl("0812-0000-0000", "Halo"))).toBe(true);
    expect(isWhatsAppChat(buildWhatsAppShareUrl("Halo"))).toBe(false);
    expect(isWhatsAppChat("https://example.com/")).toBe(false);
  });
});
