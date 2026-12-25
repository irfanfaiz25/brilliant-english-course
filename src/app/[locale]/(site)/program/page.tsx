import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";

import { ClosingCtaSection } from "@/components/site/closing-cta-section";
import { PageCanvas } from "@/components/site/page-canvas";
import { ActivitiesSection } from "@/features/activities/components/activities-section";
import { getActivities } from "@/features/activities/queries";
import { getLevels } from "@/features/programs/queries";
import { pageMetadata } from "@/features/seo/pages";
import { routing } from "@/i18n/routing";

import { CompareSection } from "./_sections/compare-section";
import { LevelDetail } from "./_sections/level-detail";
import { ProgramHero } from "./_sections/program-hero";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/program">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  return pageMetadata("program", locale);
}

/**
 * Program page (Phase 5b, revision V1 in ADR-049): one section per level (anchors `#<slug>`), then
 * activities (`#kegiatan`), a level comparison and a closing call to action.
 */
export default async function ProgramPage({ params }: PageProps<"/[locale]/program">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return null;

  const t = await getTranslations("Program");
  const tWhatsApp = await getTranslations("WhatsApp");
  const [levels, activities] = await Promise.all([getLevels(locale), getActivities(locale)]);

  return (
    <PageCanvas>
      <ProgramHero levels={levels} />
      {levels.map((level, index) => (
        <LevelDetail
          key={level.slug}
          level={level}
          reversed={index % 2 === 1}
          aboveFold={index === 0}
        />
      ))}
      <ActivitiesSection activities={activities} id="kegiatan" />
      <CompareSection levels={levels} />
      <ClosingCtaSection
        title={t("cta.title")}
        lead={t("cta.lead")}
        primaryLabel={t("cta.primary")}
        secondaryLabel={t("cta.secondary")}
        whatsappMessage={tWhatsApp("general")}
      />
    </PageCanvas>
  );
}
