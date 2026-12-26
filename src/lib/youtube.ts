import { withCircuitBreaker } from "@/lib/circuit-breaker";

export interface VerifiedYouTubeVideo {
  videoId: string;
  title: string;
  channelTitle: string;
  thumbnailUrl?: string;
  url: string;
}

/**
 * Queries YouTube Data API v3 when YOUTUBE_API_KEY is configured in env.
 * Never fabricates video IDs — returns [] cleanly if key is absent or request fails.
 */
export async function searchVerifiedCookingVideos(
  dishTitle: string,
  diet?: string,
  maxResults = 2,
): Promise<VerifiedYouTubeVideo[]> {
  const apiKey = process.env.YOUTUBE_API_KEY?.trim();
  if (!apiKey) return [];

  const cleanTitle = dishTitle.replace(/[^\p{L}\p{N}\s-]/gu, " ").trim();
  if (!cleanTitle) return [];

  const suffix =
    diet === "jain"
      ? "jain recipe"
      : diet === "veg"
        ? "veg recipe"
        : "recipe tutorial";
  const q = `${cleanTitle} ${suffix}`.trim();

  try {
    return await withCircuitBreaker("youtube_data_api", async () => {
      const url = new URL("https://www.googleapis.com/youtube/v3/search");
      url.searchParams.set("part", "snippet");
      url.searchParams.set("type", "video");
      url.searchParams.set("videoEmbeddable", "true");
      url.searchParams.set("safeSearch", "strict");
      url.searchParams.set(
        "maxResults",
        String(Math.min(Math.max(maxResults, 1), 3)),
      );
      url.searchParams.set("q", q);
      url.searchParams.set("key", apiKey);

      const res = await fetch(url.toString(), {
        signal: AbortSignal.timeout(4000),
      });
      if (!res.ok) {
        throw new Error(`YouTube HTTP ${res.status}`);
      }

      const data = (await res.json()) as {
        items?: Array<{
          id?: { videoId?: string };
          snippet?: {
            title?: string;
            channelTitle?: string;
            thumbnails?: {
              medium?: { url?: string };
              default?: { url?: string };
            };
          };
        }>;
      };

      return (data.items ?? [])
        .filter((item) => Boolean(item.id?.videoId && item.snippet?.title))
        .map((item) => {
          const videoId = item.id!.videoId!;
          return {
            videoId,
            title: item.snippet!.title!,
            channelTitle: item.snippet!.channelTitle ?? "YouTube",
            thumbnailUrl:
              item.snippet!.thumbnails?.medium?.url ??
              item.snippet!.thumbnails?.default?.url,
            url: `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`,
          };
        });
    });
  } catch {
    return [];
  }
}
