// Computes `social_relevance_pct` for a world article from whichever free sources are actually
// configured. The superset is {Reddit, YouTube, multi-source-crawl-hit}; Reddit/YouTube drop out
// silently when their credentials aren't set, so the percentage is honest about what it actually
// measured rather than padded out against sources that were never checked. Instagram/X are not
// included: neither offers a free search API for this kind of query.
//
// `mentions` is NOT computed here — it comes directly from the crawler's own cross-source
// clustering (how many distinct domains reported the same story), which is a real, grounded
// number rather than a proxy API count.
import "dotenv/config";
import type { SourceRef } from "../shared/types.js";
import { isRedditConfigured, searchReddit } from "../shared/reddit.js";

export interface SocialSignal {
  socialRelevancePct: number;
  sources: SourceRef[];
}

async function youtubeCount(topic: string): Promise<{ count: number; sources: SourceRef[] } | null> {
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) return null;
  const url = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=5&q=${encodeURIComponent(topic)}&key=${key}`;
  const res = await fetch(url);
  if (!res.ok) return { count: 0, sources: [] };
  const data = (await res.json()) as { items: { id: { videoId: string }; snippet: { title: string } }[] };
  return {
    count: data.items.length,
    sources: data.items.map((i) => ({ type: "other" as const, url: `https://youtube.com/watch?v=${i.id.videoId}`, title: i.snippet.title })),
  };
}

export async function computeSocialSignal(topic: string, crawledSourceCount: number): Promise<SocialSignal> {
  const redditAvailable = await isRedditConfigured();
  const [reddit, youtube] = await Promise.all([
    redditAvailable ? searchReddit(topic, 5) : Promise.resolve(null),
    youtubeCount(topic),
  ]);

  const providers: { hit: boolean; sources: SourceRef[] }[] = [
    { hit: crawledSourceCount > 1, sources: [] },
  ];
  const sources: SourceRef[] = [];

  if (reddit !== null) {
    const redditSources = reddit.map((r) => ({ type: "reddit" as const, url: r.url, title: r.title }));
    providers.push({ hit: reddit.length > 0, sources: redditSources });
    sources.push(...redditSources);
  }
  if (youtube !== null) {
    providers.push({ hit: youtube.count > 0, sources: youtube.sources });
    sources.push(...youtube.sources);
  }

  const socialRelevancePct = (providers.filter((p) => p.hit).length / providers.length) * 100;
  return { socialRelevancePct, sources: sources.slice(0, 10) };
}
