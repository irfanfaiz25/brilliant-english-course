import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getFormatter, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { PageCanvas } from "@/components/site/page-canvas";
import { PageHero } from "@/components/site/page-hero";
import { Section } from "@/components/site/section";
import { pageMetadata } from "@/features/seo/pages";
import { getContactSettings } from "@/features/settings/queries";
import { routing } from "@/i18n/routing";
import { buildWhatsAppUrl } from "@/lib/whatsapp";

/** Date of the last change to the text; update it together with the `Privacy` messages. */
const UPDATED_AT = new Date("2026-12-30T00:00:00Z");
const ANALYTICS_OPT_OUT_URL = "https://tools.google.com/dlpage/gaoptout";

const linkClass = "font-semibold text-primary underline underline-offset-4";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/kebijakan-privasi">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  return pageMetadata("privacy", locale);
}

/**
 * Privacy policy. The text describes what the code does (partner form, contact message, analytics,
 * backups), so it lives in the messages and changes with the code, not in admin (ADR-054).
 */
export default async function PrivacyPage({ params }: PageProps<"/[locale]/kebijakan-privasi">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return null;

  const [t, tNav, format, contact] = await Promise.all([
    getTranslations("Privacy"),
    getTranslations("Nav"),
    getFormatter(),
    getContactSettings(),
  ]);

  return (
    <PageCanvas>
      <PageHero
        id="privacy-title"
        breadcrumbs={[
          { label: tNav("home"), href: "/" },
          { label: t("title"), href: "/kebijakan-privasi" },
        ]}
        overline={t("overline")}
        title={t("title")}
        lead={t("lead")}
      >
        <p className="text-body-sm text-muted-foreground">
          {t("updated", {
            date: format.dateTime(UPDATED_AT, { dateStyle: "long", timeZone: "UTC" }),
          })}
        </p>
      </PageHero>

      <Section spacing="none" className="pb-20 md:pb-28" aria-labelledby="privacy-title">
        <div className="flex max-w-3xl flex-col gap-10 pt-4">
          <Topic title={t("collected.title")}>
            <p>{t("collected.text")}</p>
            <ul className="flex list-disc flex-col gap-2 pl-5">
              <li>{t("collected.partner")}</li>
              <li>{t("collected.contact")}</li>
              <li>{t("collected.visits")}</li>
              <li>{t("collected.technical")}</li>
            </ul>
          </Topic>
          <Topic title={t("use.title")}>
            <p>{t("use.text")}</p>
          </Topic>
          <Topic title={t("analytics.title")}>
            <p>{t("analytics.text")}</p>
            <p>
              {t.rich("analytics.optOut", {
                link: (chunks) => (
                  <a
                    href={ANALYTICS_OPT_OUT_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={linkClass}
                  >
                    {chunks}
                  </a>
                ),
              })}
            </p>
          </Topic>
          <Topic title={t("sharing.title")}>
            <p>{t("sharing.text")}</p>
          </Topic>
          <Topic title={t("retention.title")}>
            <p>{t("retention.text")}</p>
          </Topic>
          <Topic title={t("children.title")}>
            <p>{t("children.text")}</p>
          </Topic>
          <Topic title={t("rights.title")}>
            <p>{t("rights.text")}</p>
            <p>
              {t.rich("rights.contact", {
                address: contact.email,
                email: (chunks) => (
                  <a href={`mailto:${contact.email}`} className={linkClass}>
                    {chunks}
                  </a>
                ),
                whatsapp: (chunks) => (
                  <a
                    href={buildWhatsAppUrl(contact.whatsapp)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={linkClass}
                  >
                    {chunks}
                  </a>
                ),
              })}
            </p>
          </Topic>
          <Topic title={t("changes.title")}>
            <p>{t("changes.text")}</p>
          </Topic>
        </div>
      </Section>
    </PageCanvas>
  );
}

function Topic({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 text-body text-muted-foreground">
      <h2 className="text-h3 text-foreground">{title}</h2>
      {children}
    </div>
  );
}
