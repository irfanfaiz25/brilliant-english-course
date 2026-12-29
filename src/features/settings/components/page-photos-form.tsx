"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { Controller, useForm, useWatch } from "react-hook-form";

import { FormFooter } from "@/components/admin/form-footer";
import { MediaPicker } from "@/components/admin/media-picker";
import { UnsavedChangesGuard } from "@/components/admin/unsaved-changes-guard";
import { useFormErrorText } from "@/components/admin/use-form-error-text";
import { useSaveForm } from "@/components/admin/use-save-form";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { limits } from "@/config/limits";
import type { MediaOption } from "@/features/media/admin-queries";
import { routing } from "@/i18n/routing";

import { updatePagePhotos } from "../actions";
import { bundledPagePhotos } from "../defaults";
import { pagePhotosSchema, type PagePhotos, type PagePhotosInput } from "../schema";

/** The places, in the order visitors meet them. */
const slots = ["homeHero", "partnershipHero", "partnerPanel"] as const;

type PagePhotosFormProps = {
  defaultValues: PagePhotosInput;
  mediaOptions: readonly MediaOption[];
  canUploadMedia: boolean;
  /** Read-only for roles that may view but not change settings. */
  canEdit: boolean;
};

/** Photos in fixed places of the public pages (the `pagePhotos` setting, ADR-052). */
export function PagePhotosForm({
  defaultValues,
  mediaOptions,
  canUploadMedia,
  canEdit,
}: PagePhotosFormProps) {
  const t = useTranslations("AdminSettings.photos");
  const tLocales = useTranslations("AdminSettings.locales");
  const errorText = useFormErrorText();
  const form = useForm<PagePhotosInput, unknown, PagePhotos>({
    resolver: zodResolver(pagePhotosSchema),
    defaultValues,
  });
  const { errors, isDirty } = form.formState;
  const homeImageId = useWatch({ control: form.control, name: "homeHero.imageId" });
  const { onSubmit, isPending } = useSaveForm(form, updatePagePhotos);

  return (
    <form onSubmit={onSubmit} noValidate>
      <UnsavedChangesGuard when={isDirty && !isPending} />
      <fieldset disabled={!canEdit} className="flex flex-col gap-8">
        {slots.map((slot) => (
          <div key={slot} role="group" aria-label={t(slot)} className="flex flex-col gap-3">
            <Controller
              control={form.control}
              name={`${slot}.imageId`}
              render={({ field, fieldState }) => (
                <MediaPicker
                  value={field.value}
                  onChange={(id) => {
                    field.onChange(id);
                    // The description belongs to the photo it was written for.
                    if (slot === "homeHero") {
                      form.setValue("homeHero.alt", { id: "", en: "" }, { shouldDirty: true });
                    }
                  }}
                  options={mediaOptions}
                  canUpload={canUploadMedia}
                  label={t(slot)}
                  error={errorText(fieldState.error?.message)}
                  disabled={!canEdit}
                  fallbackSrc={bundledPagePhotos[slot].src}
                />
              )}
            />
            <p className="text-body-sm text-muted-foreground">{t(`${slot}Hint`)}</p>
            {/* The bundled photo has its own description; a picked one needs a new one. */}
            {slot === "homeHero" && homeImageId && (
              <div className="grid gap-5 sm:grid-cols-2">
                {routing.locales.map((locale) => (
                  <Field
                    key={locale}
                    label={t("alt", { locale: tLocales(locale) })}
                    description={t("altHint")}
                    error={errorText(errors.homeHero?.alt?.[locale]?.message)}
                  >
                    {(control) => (
                      <Input
                        {...control}
                        {...form.register(`homeHero.alt.${locale}`)}
                        maxLength={limits.settings.photoAltMax}
                        autoComplete="off"
                      />
                    )}
                  </Field>
                ))}
              </div>
            )}
          </div>
        ))}
        {canEdit && (
          <FormFooter isDirty={isDirty} isPending={isPending} onReset={() => form.reset()} />
        )}
      </fieldset>
    </form>
  );
}
