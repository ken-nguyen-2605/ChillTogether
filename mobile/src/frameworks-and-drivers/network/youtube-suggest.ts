/**
 * Layer 4 (Frameworks & Drivers): Fetches YouTube-style query autocomplete suggestions
 * from Google's public suggest endpoint with a short timeout and offline-safe fallback.
 */
export async function fetchYoutubeAutocomplete(query: string, maxResults = 8): Promise<string[]> {
  const trimmed = query.trim();
  if (!trimmed) {
    return [];
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1500);

  try {
    const encoded = encodeURIComponent(trimmed);
    const response = await fetch(
      `https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&q=${encoded}`,
      { signal: controller.signal },
    );
    if (!response.ok) {
      return [];
    }

    const parsed = (await response.json()) as unknown;
    const rawList = Array.isArray(parsed) && Array.isArray(parsed[1]) ? parsed[1] : [];
    return rawList
      .filter((entry): entry is string => typeof entry === "string" && entry.trim().length > 0)
      .map((entry) => entry.trim())
      .slice(0, maxResults);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}
