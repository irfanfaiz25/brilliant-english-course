import { UsersRoundIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { PartnerPanel } from "@/components/site/partner-panel";
import { Button } from "@/components/ui/button";
import { getContactSettings, type PagePhoto } from "@/features/settings/queries";
import { Link } from "@/i18n/navigation";
import { buildWhatsAppUrl } from "@/lib/whatsapp";

/** Closing call to action of Kemitraan: apply, or talk it through on WhatsApp. */
export async function PartnerCtaSection({
  activeUnits,
  photo,
}: {
  activeUnits: number;
  photo: PagePhoto;
}) {
  const [t, tWhatsApp, { whatsapp }] = await Promise.all([
    getTranslations("Partnership.cta"),
    getTranslations("WhatsApp"),
    getContactSettings(),
  ]);

  return (
    <PartnerPanel
      titleId="partner-cta-title"
      photo={photo}
      className="pb-20 md:pb-28"
      note={
        <>
          <UsersRoundIcon aria-hidden />
          {t("joined", { count: activeUnits })}
        </>
      }
      actions={
        <>
          <Button asChild variant="partner" size="lg" pop>
            <Link href={{ pathname: "/kemitraan", hash: "daftar" }}>{t("primary")}</Link>
          </Button>
          <Button asChild variant="whatsapp" size="lg" pop>
            <a
              href={buildWhatsAppUrl(whatsapp, tWhatsApp("partner"))}
              target="_blank"
              rel="noopener noreferrer"
            >
              {t("secondary")}
            </a>
          </Button>
        </>
      }
    />
  );
}
