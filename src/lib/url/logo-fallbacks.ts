export function buildClientFallbackLogoUrls(domain: string): string[] {
  const clean = domain
    .trim()
    .replace(/^www\./i, '')
    .toLowerCase();
  if (!clean) return [];
  return [
    `https://www.google.com/s2/favicons?domain=${encodeURIComponent(clean)}&sz=128`,
    `https://icons.duckduckgo.com/ip3/${encodeURIComponent(clean)}.ico`,
  ];
}
