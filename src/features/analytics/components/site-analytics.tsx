"use client";

import { usePathname } from "next/navigation";
import Script from "next/script";
import { Suspense, useEffect } from "react";

import { analyticsId, isWhatsAppChat, startAnalytics, trackEvent, trackPageView } from "../track";

/** How long a page view waits for the page's title: checked every 100 ms, for 2 s at most. */
const TITLE_CHECK_MS = 100;
const TITLE_CHECKS = 20;

/**
 * One page view per page; the first one is counted by `startAnalytics`. The raw pathname is needed: the locale-aware `usePathname` returns the
 * same route pattern for every unit. The effect can run twice for one navigation (the default locale
 * is a rewrite), so `trackPageView` ignores a repeated path. Filters live in the query string and are not new pages.
 */
function PageViews() {
  const pathname = usePathname();

  useEffect(() => {
    startAnalytics();
    // After a client navigation the new `<title>` streams in slightly later than the page.
    let checks = 0;
    const timer = setInterval(() => {
      checks += 1;
      if (!document.title && checks < TITLE_CHECKS) return;
      clearInterval(timer);
      trackPageView();
    }, TITLE_CHECK_MS);
    return () => clearInterval(timer);
  }, [pathname]);

  return null;
}

/** Google Analytics of the public site; renders nothing where no measurement ID is set. */
export function SiteAnalytics() {
  useEffect(() => {
    // One listener instead of a client component around every WhatsApp button. The mobile menu
    // belongs to the header but is rendered in a portal outside it.
    const onClick = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      if (!link || !isWhatsAppChat(link.href)) return;
      const area = link.closest("header, [data-site-menu]")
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
        <PageViews />
      </Suspense>
      <Script
        src={`https://www.googletagmanager.com/gtag/js?id=${analyticsId}`}
        strategy="lazyOnload"
      />
    </>
  );
}
