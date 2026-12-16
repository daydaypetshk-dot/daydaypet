export type NativeShareResult = "shared" | "copied" | "cancelled" | "failed";

export async function shareWithNativeFallback(params: {
  title: string;
  text?: string;
  url: string;
}): Promise<NativeShareResult> {
  const title = params.title.trim();
  const url = params.url.trim();
  const text = (params.text || `${title}｜日日寵 DayDayPet`).trim();

  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      await navigator.share({ title, text, url });
      return "shared";
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        return "cancelled";
      }
      // Fall through to clipboard fallback if native share failed unexpectedly
    }
  }

  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(url);
      return "copied";
    } catch {
      // ignore
    }
  }

  return "failed";
}
