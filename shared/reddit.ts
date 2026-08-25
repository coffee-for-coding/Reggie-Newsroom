// Reddit blocks unauthenticated `.json` requests from most cloud/datacenter IPs (403).
// Client-credentials OAuth (no user login) is required for reliable read-only access.
// Returns null whenever REDDIT_CLIENT_ID/SECRET aren't configured — callers should degrade
// gracefully rather than treat that as an error.
let redditToken: { value: string; expiresAt: number } | null = null;

async function getRedditToken(): Promise<string | null> {
  const id = process.env.REDDIT_CLIENT_ID;
  const secret = process.env.REDDIT_CLIENT_SECRET;
  if (!id || !secret) return null;
  if (redditToken && redditToken.expiresAt > Date.now()) return redditToken.value;

  const res = await fetch("https://www.reddit.com/api/v1/access_token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": process.env.REDDIT_USER_AGENT ?? "reggie-newsroom/0.1",
    },
    body: "grant_type=client_credentials",
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { access_token: string; expires_in: number };
  redditToken = { value: data.access_token, expiresAt: Date.now() + data.expires_in * 1000 - 30_000 };
  return redditToken.value;
}

export interface RedditPost {
  title: string;
  url: string;
  score: number;
  numComments: number;
}

export async function isRedditConfigured(): Promise<boolean> {
  return (await getRedditToken()) !== null;
}

export async function searchReddit(query: string, limit = 10): Promise<RedditPost[]> {
  const token = await getRedditToken();
  if (!token) return [];
  const url = `https://oauth.reddit.com/search?q=${encodeURIComponent(query)}&sort=new&limit=${limit}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}`, "User-Agent": process.env.REDDIT_USER_AGENT ?? "reggie-newsroom/0.1" },
  });
  if (!res.ok) return [];
  const data = (await res.json()) as {
    data: { children: { data: { title: string; permalink: string; score: number; num_comments: number } }[] };
  };
  return data.data.children.map((c) => ({
    title: c.data.title,
    url: `https://reddit.com${c.data.permalink}`,
    score: c.data.score,
    numComments: c.data.num_comments,
  }));
}
