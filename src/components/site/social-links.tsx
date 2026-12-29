import { BrandIcon } from "@/components/icons/brand-icon";
import { socialNetworkNames } from "@/config/site";
import type { SocialLink } from "@/features/settings/social-links";

type SocialLinksProps = {
  links: readonly SocialLink[];
  /** Accessible name of a link, e.g. "Ikuti kami di Instagram". */
  label: (network: string) => string;
};

/** Round icon links to BEC's social profiles, on dark surfaces. Renders nothing without links. */
export function SocialLinks({ links, label }: SocialLinksProps) {
  if (links.length === 0) return null;
  return (
    <ul className="flex gap-2">
      {links.map(({ network, url }) => (
        <li key={network}>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={label(socialNetworkNames[network])}
            className="inline-flex size-11 items-center justify-center rounded-full bg-white/10 text-inverse-foreground transition-[background-color,transform] duration-(--duration-fast) hover:-translate-y-0.5 hover:bg-white/20"
          >
            <BrandIcon name={network} className="size-5" />
          </a>
        </li>
      ))}
    </ul>
  );
}
