/**
 * Pages of the old WordPress site (its `wp-sitemap.xml` on 2026-12-29) and where each one lives
 * now, so search results and shared links keep working after launch (ADR-052). `/` and `/blog`
 * kept their address; the old site had no posts. Read by `next.config.ts`, so keep it import-free.
 */
export const legacyPaths = {
  "/kemitraan-bec": "/kemitraan",
  "/kontak-kami": "/kontak",
  "/daftar-mitra-bec": "/unit",
  "/daftar-mitra-bec-course": "/unit",
  "/formulir-bergabung-2": "/kemitraan#daftar",
} as const;

/** Permanent redirects for `next.config.ts`. */
export const legacyRedirects = Object.entries(legacyPaths).map(([source, destination]) => ({
  source,
  destination,
  permanent: true as const,
}));
