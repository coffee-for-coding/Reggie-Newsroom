// Node wrapper around crawler/world_crawler.py — spawns it as a child process, feeds the
// country + its source list on stdin, and reads back a newline-delimited JSON progress stream
// (one source_start/source_done event per source, then a final "result" event).
import { spawn } from "node:child_process";
import path from "node:path";
import "dotenv/config";

export interface CrawledArticle {
  headline: string;
  url: string;
  summary: string;
  image: string | null;
  publishedAt: string | null;
  sourceName: string;
  language: string;
  topic: string;
  sourceDomains: string[];
  urls: string[];
}

export type CrawlProgressEvent =
  | { event: "source_start"; domain: string; index: number; total: number }
  | { event: "source_done"; domain: string; index: number; total: number; count: number }
  | { event: "translating"; count: number }
  | { event: "result"; articles: CrawledArticle[] };

const SCRIPT_PATH = path.join(process.cwd(), "crawler", "world_crawler.py");
const PYTHON_BIN = process.env.PYTHON_BIN ?? "python";
// Local LLM inference on a large candidate set (up to 250 headlines) is slow on mixed CPU/GPU
// hardware — generously above the crawler's own internal 850s Ollama request timeout.
const CRAWL_TIMEOUT_MS = 900_000;

export function runPythonCrawler(
  country: string,
  sources: string[],
  onProgress?: (event: CrawlProgressEvent) => void,
): Promise<CrawledArticle[]> {
  return new Promise((resolve, reject) => {
    const child = spawn(PYTHON_BIN, [SCRIPT_PATH], { env: process.env });

    let buffer = "";
    let stderr = "";
    let articles: CrawledArticle[] | null = null;

    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`python crawler timed out after ${CRAWL_TIMEOUT_MS}ms for ${country}`));
    }, CRAWL_TIMEOUT_MS);

    child.stdout.on("data", (chunk: Buffer) => {
      buffer += chunk.toString();
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? ""; // last (possibly incomplete) line stays buffered
      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const parsed = JSON.parse(line) as CrawlProgressEvent;
          if (parsed.event === "result") articles = parsed.articles;
          else onProgress?.(parsed);
        } catch {
          // stray non-JSON stdout line — ignore rather than fail the whole crawl
        }
      }
    });
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (stderr) console.warn(`[world_crawler.py ${country}] ${stderr.trim()}`);
      if (code !== 0) {
        reject(new Error(`python crawler exited ${code} for ${country}: ${stderr.slice(0, 500)}`));
        return;
      }
      if (articles === null) {
        reject(new Error(`crawler for ${country} closed without a result event`));
        return;
      }
      resolve(articles);
    });

    child.stdin.write(JSON.stringify({ country, sources }));
    child.stdin.end();
  });
}
