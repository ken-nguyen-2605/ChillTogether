/**
 * Strips diacritics (including Vietnamese combining marks and đ/Đ) and lowercases
 * text for accent-insensitive search matching.
 */
export function normalizeForSearch(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .trim();
}
