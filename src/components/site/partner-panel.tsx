import { CheckIcon } from "lucide-react";
import Image from "next/image";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { Reveal } from "@/components/motion/reveal";
import { DecorBlob } from "@/components/site/decor-blob";
import { Doodle } from "@/components/site/doodle";
import { Section } from "@/components/site/section";
import { SectionHeader } from "@/components/site/section-header";
import type { PagePhoto } from "@/features/settings/queries";
import { cn } from "@/lib/utils";

type PartnerPanelProps = {
  titleId: string;
  photo: PagePhoto;
  /** Short fact pill under the benefits. */
  note: ReactNode;
  /** The calls to action (buttons). */
  actions: ReactNode;
  /** Optional card floating over the photo's corner. */
  badge?: ReactNode;
  className?: string;
};

/**
 * "Open a BEC unit" panel for prospective partners: a dark rounded panel floating on the canvas
 * (not a full-width band, so the page background stays continuous). Home and Kemitraan share it.
 */
export async function PartnerPanel({
  titleId,
  photo,
  note,
  actions,
  badge,
  className,
}: PartnerPanelProps) {
  const t = await getTranslations("PartnerPanel");
  const benefits = [t("benefit1"), t("benefit2"), t("benefit3")];

  return (
    <Section aria-labelledby={titleId} spacing="compact" className={cn(className)}>
      <Reveal>
        <div className="relative isolate overflow-hidden rounded-3xl bg-gradient-teal-deep px-6 py-12 text-inverse-foreground shadow-lg sm:px-10 lg:px-16 lg:py-16">
          <DecorBlob tone="inverse" className="parallax-strong -top-24 -left-24 size-96" />
          <DecorBlob
            tone="partner"
            className="parallax-soft -right-24 -bottom-32 size-96 opacity-70"
          />
          <Doodle
            shape="squiggle"
            tone="highlight"
            className="top-10 right-[38%] hidden w-16 lg:block"
          />
          <Doodle shape="dots" tone="soft" className="bottom-10 left-[44%] size-14 opacity-40" />

          <div className="grid items-center gap-12 lg:grid-cols-[1.15fr_1fr]">
            <div className="flex flex-col gap-7">
              <SectionHeader
                id={titleId}
                overline={t("overline")}
                title={t("title")}
                lead={t("lead")}
                tone="inverse"
              />
              <ul className="flex flex-col gap-3">
                {benefits.map((benefit) => (
                  <li
                    key={benefit}
                    className="flex items-center gap-3 text-body text-inverse-foreground"
                  >
                    <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-sunny-300 text-highlight-foreground">
                      <CheckIcon aria-hidden className="size-4" />
                    </span>
                    {benefit}
                  </li>
                ))}
              </ul>
              <p className="inline-flex w-fit items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-body-sm text-inverse-muted [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-sunny-300">
                {note}
              </p>
              <div className="flex flex-col gap-3 sm:flex-row">{actions}</div>
            </div>

            <div className="relative mx-auto w-full max-w-sm lg:max-w-none">
              <span
                aria-hidden
                className="absolute -inset-3 -z-10 -rotate-3 rounded-2xl bg-white/10"
              />
              <div className="relative aspect-[4/5] overflow-hidden rounded-2xl border-4 border-white/20 shadow-lg lg:aspect-square">
                <Image
                  src={photo.src}
                  alt=""
                  fill
                  sizes="(min-width: 1024px) 32vw, 90vw"
                  className="object-cover"
                />
              </div>
              {badge}
            </div>
          </div>
        </div>
      </Reveal>
    </Section>
  );
}
