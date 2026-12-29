import { HandshakeIcon, MapPinnedIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { CountUp } from "@/components/motion/count-up";
import { PartnerPanel } from "@/components/site/partner-panel";
import { Button } from "@/components/ui/button";
import { getQuotaRules } from "@/features/quota/queries";
import type { PagePhoto } from "@/features/settings/queries";
import { Link } from "@/i18n/navigation";

/** Partnership teaser for prospective partners: quota note and the number of units so far. */
export async function PartnershipSection({
  activeUnits,
  photo,
}: {
  activeUnits: number;
  photo: PagePhoto;
}) {
  const [t, rules] = await Promise.all([getTranslations("Home.partnership"), getQuotaRules()]);

  return (
    <PartnerPanel
      titleId="partnership-title"
      photo={photo}
      note={
        <>
          <MapPinnedIcon aria-hidden />
          {t("quotaNote", { max: rules.unitsPerVillage })}
        </>
      }
      actions={
        <>
          <Button asChild variant="partner" size="lg" pop>
            <Link href={{ pathname: "/kemitraan", hash: "daftar" }}>
              <HandshakeIcon aria-hidden />
              {t("primaryCta")}
            </Link>
          </Button>
          <Button asChild variant="inverse" size="lg" pop>
            <Link href="/kemitraan">{t("secondaryCta")}</Link>
          </Button>
        </>
      }
      badge={
        <p className="absolute -bottom-6 -left-4 flex animate-float items-center gap-3 rounded-2xl bg-background px-5 py-3 text-foreground shadow-lg motion-reduce:animate-none sm:-left-8">
          <span className="text-h3 text-partner">
            <CountUp value={activeUnits} suffix="+" />
          </span>
          <span className="max-w-28 text-caption text-muted-foreground">{t("joinedLabel")}</span>
        </p>
      }
    />
  );
}
