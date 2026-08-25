// Prompter: proofreads the Reporter's draft for grammar, clarity, factual-tone consistency.
import type { Story } from "../shared/types.js";
import { complete } from "../shared/llm.js";

export async function proofStory(story: Story): Promise<Story> {
  const raw = await complete(
    "You are a copy editor for a news broadcast. Fix grammar, tighten phrasing, remove redundancy. Do not change facts or add new claims. Output JSON only: {\"headline\": string, \"points\": string[]}.",
    `Headline: ${story.headline}\nPoints:\n${story.bodyPoints.map((p) => `- ${p}`).join("\n")}`,
  );

  try {
    const parsed = JSON.parse(raw);
    // Same guard as the Reporter: only take points that are actually an array of strings.
    const points =
      Array.isArray(parsed.points) && parsed.points.every((p: unknown) => typeof p === "string")
        ? (parsed.points as string[])
        : story.bodyPoints;
    const headline = typeof parsed.headline === "string" ? parsed.headline : story.headline;
    return { ...story, headline, bodyPoints: points, status: "prompted" };
  } catch {
    return { ...story, status: "prompted" };
  }
}
