import { socialNetworks, type SocialNetwork } from "@/config/site";

import type { ContactSettings } from "./schema";

export type SocialLink = { network: SocialNetwork; url: string };

/**
 * The social profiles to show on the site. A network without a URL is left out, and so is one
 * whose URL is only the network's own home page (the placeholder of older settings).
 */
export function socialLinks(social: ContactSettings["social"]): SocialLink[] {
  return socialNetworks.flatMap((network) => {
    const url = social[network];
    return url && new URL(url).pathname !== "/" ? [{ network, url }] : [];
  });
}
