import { UsersRoundIcon } from "lucide-react";
import Image from "next/image";
import { getTranslations } from "next-intl/server";

import { Reveal } from "@/components/motion/reveal";
import { Stagger, StaggerItem } from "@/components/motion/stagger";
import { DecorBlob } from "@/components/site/decor-blob";
import { Section } from "@/components/site/section";
import { SectionHeader } from "@/components/site/section-header";
import { placeholderImages } from "@/config/placeholder-images";
import { ItemIcon } from "@/features/partners/components/item-icon";
import type { PartnershipPage } from "@/features/partners/queries";

/**
 * BEC training (ADR-041, ADR-049): the training formats beside one photo of a training session.
 */
export async function TrainingSection({ training }: { training: PartnershipPage["training"] }) {
  const t = await getTranslations("Partnership.training");
  const photo = training.photo ?? { src: placeholderImages.levelIntro.src, alt: "" };

  return (
    <Section id="pelatihan" aria-labelledby="training-title" className="scroll-mt-16">
      <DecorBlob tone="highlight" className="parallax-soft top-20 -left-24 size-80" />
      <SectionHeader
        id="training-title"
        overline={t("overline")}
        title={t("title")}
        lead={t("lead")}
      />

      <div className="mt-10 grid grid-cols-1 items-center gap-12 lg:mt-14 lg:grid-cols-2">
        <Stagger as="ul" className="order-last flex min-w-0 flex-col gap-3 lg:order-none">
          {training.formats.map((format) => (
            <StaggerItem
              key={format.title}
              as="li"
              className="flex items-start gap-3 rounded-2xl border border-border/60 bg-card p-4 shadow-card"
            >
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                <ItemIcon item={format} className="size-5" />
              </span>
              <span className="flex flex-col gap-0.5">
                <span className="text-label text-foreground">{format.title}</span>
                {format.text && (
                  <span className="text-body-sm text-muted-foreground">{format.text}</span>
                )}
              </span>
            </StaggerItem>
          ))}
        </Stagger>

        <Reveal className="mx-auto w-full max-w-xl min-w-0 lg:max-w-none">
          <div className="relative">
            <span
              aria-hidden
              className="absolute -inset-3 -z-10 rotate-2 rounded-3xl bg-highlight-soft"
            />
            <div className="relative aspect-[3/2] overflow-hidden rounded-3xl border-4 border-background shadow-lg">
              <Image
                src={photo.src}
                alt={photo.alt || t("photoAlt")}
                fill
                sizes="(min-width: 1024px) 50vw, 90vw"
                className="object-cover"
              />
            </div>
            <p className="absolute -bottom-4 -left-2 inline-flex items-center gap-2 rounded-full bg-background px-4 py-2.5 text-label text-foreground shadow-lg sm:-left-5">
              <UsersRoundIcon aria-hidden className="size-4 text-partner" />
              {t("badge")}
            </p>
          </div>
        </Reveal>
      </div>
    </Section>
  );
}
