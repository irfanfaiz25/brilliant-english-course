import { publicEnv } from "@/lib/public-env";

/**
 * Google Analytics 4 events of the public site (ADR-054). Nothing personal is ever sent: no names,
 * numbers, form values or link addresses (a WhatsApp link can contain the applicant's name).
 */
export type AnalyticsEvents = {
  /** A visitor opens a WhatsApp chat; `area` is the part of the page it started from. */
  whatsapp_click: { area: "header" | "footer" | "content" | "contact_form" };
  /** A stored partner application (GA4's recommended event name for leads). */
  generate_lead: { form: "partner" };
};

declare global {
  interface Window {
    dataLayer?: unknown[];
  }
}

/** Set only where visits should be measured: the production build (docs/DEPLOY.md § 2). */
export const analyticsId = publicEnv.NEXT_PUBLIC_GA_ID;

/** Campaign parameters GA4 needs to name the source of a visit; every other one is dropped. */
const CAMPAIGN_PARAMS = /^(utm_[a-z_]+|gclid|gbraid|wbraid|fbclid)$/;

/** Queues a command for gtag.js, which replays the queue once it has loaded. */
export function gtag(..._command: unknown[]) {
  if (!analyticsId) return;
  window.dataLayer ??= [];
  // gtag.js only accepts the `arguments` object, not an array.
  // eslint-disable-next-line prefer-rest-params
  window.dataLayer.push(arguments);
}

export function trackEvent<Name extends keyof AnalyticsEvents>(
  name: Name,
  params: AnalyticsEvents[Name],
) {
  gtag("event", name, params);
}

/** Page address without search terms, filters and hash; campaign parameters stay. */
export function measuredLocation(href: string): string {
  const url = new URL(href);
  for (const key of [...url.searchParams.keys()]) {
    if (!CAMPAIGN_PARAMS.test(key)) url.searchParams.delete(key);
  }
  url.hash = "";
  return url.toString();
}

let measuredPath: string | null = null;

/**
 * Configures the tag once: measurement only, no advertising features (ADR-054). The `js`
 * command itself counts the current page, even with `send_page_view: false` on `config`. So the
 * first page gets no `page_view` of ours, and the cleaned addresses must be set before `js`: set
 * later, the full ones with their query strings are sent. The referrer can be a page of this site.
 */
export function startAnalytics() {
  if (measuredPath !== null) return;
  const { href, pathname } = window.location;
  measuredPath = pathname;
  gtag("consent", "default", {
    analytics_storage: "granted",
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
  });
  const { referrer } = window.document;
  gtag("set", {
    page_location: measuredLocation(href),
    ...(referrer ? { page_referrer: measuredLocation(referrer) } : {}),
  });
  gtag("js", new Date());
  gtag("config", analyticsId, {
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  });
}

/** Counts a page the visitor moved to, once until they move to another path. */
export function trackPageView() {
  const { href, pathname } = window.location;
  if (pathname === measuredPath) return;
  measuredPath = pathname;
  gtag("set", { page_location: measuredLocation(href) });
  gtag("event", "page_view");
}

/** Whether a link opens a chat with BEC or a unit. Share links have no number and don't count. */
export function isWhatsAppChat(href: string): boolean {
  return /^https:\/\/wa\.me\/\d/.test(href);
}
