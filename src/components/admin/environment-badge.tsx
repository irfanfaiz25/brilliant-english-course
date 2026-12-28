import { getTranslations } from "next-intl/server";

import { Badge } from "@/components/ui/badge";
import { adminLocale } from "@/config/admin-routes";
import { env } from "@/lib/env";

/** Tells staff they are on the test site (ADR-051), so real data is not entered there by mistake. */
export async function EnvironmentBadge() {
  if (env.APP_ENV !== "staging") return null;
  const t = await getTranslations({ locale: adminLocale, namespace: "Admin" });
  return (
    <Badge variant="warning" dot>
      {t("testEnvironment")}
    </Badge>
  );
}
