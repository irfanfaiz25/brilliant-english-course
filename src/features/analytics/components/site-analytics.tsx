"use client";

import { usePathname } from "next/navigation";
import Script from "next/script";
import { Suspense, useEffect } from "react";

import {
  analyticsId,
  gtag,
  isWhatsAppChat,
  measuredLocation,
  trackEvent,
  trackPageView,
} from "../track";

let configured = false;

/** Configures the tag once: measurement only, no advertising features (ADR-054). */
function configure(id: string) {
  if (configured) return;
  configured = true;
  gtag("consent", "default", {
    analytics_storage: "granted",
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
  });
  gtag("js", new Date());
  gtag("set", { page_location: measuredLocation(window.location.href) });
  gtag("config", id, {
    send_page_view: false,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  });
}

/**
 * One page view per page. The raw pathname is needed: the locale-aware `usePathname` returns the
 * same route pattern for every unit. The effect can run twice for one navigation (the default locale
 * is a rewrite), so `trackPageView` ignores a repeated path. Filters live in the query string and are not new pages.
 */
function PageViews({ id }: { id: string }) {
  const pathname = usePathname();

  useEffect(() => {
    configure(id);
    trackPageView();
  }, [id, pathname]);

  return null;
}

/** Google Analytics of the public site; renders nothing where no measurement ID is set. */
export function SiteAnalytics() {
  useEffect(() => {
    // One listener instead of a client component around every WhatsApp button.
    const onClick = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      if (!link || !isWhatsAppChat(link.href)) return;
      const area = link.closest("header")
        ? "header"
        : link.closest("footer")
          ? "footer"
          : "content";
      trackEvent("whatsapp_click", { area });
    };
    document.addEventListener("click", onClick, { capture: true });
    return () => document.removeEventListener("click", onClick, { capture: true });
  }, []);

  if (!analyticsId) return null;
  return (
    <>
      <Suspense fallback={null}>
        <PageViews id={analyticsId} />
      </Suspense>
      <Script
        src={`https://www.googletagmanager.com/gtag/js?id=${analyticsId}`}
        strategy="lazyOnload"
      />
    </>
  );
}
