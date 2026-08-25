import type { WorldArticle } from "../worldTypes.js";

function relativeTime(iso: string | null): string {
  if (!iso) return "";
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} minute${mins === 1 ? "" : "s"} ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

export default function ArticleRow({ article, onOpen }: { article: WorldArticle; onOpen: () => void }) {
  return (
    <article className="article-row d-flex gap-3 align-items-start py-3">
      <div className="flex-grow-1 min-w-0">
        {article.sourceName && <div className="article-source mb-1">{article.sourceName}</div>}
        <a
          href={article.url || undefined}
          target="_blank"
          rel="noreferrer"
          className="article-headline d-block mb-1"
        >
          {article.headline}
        </a>
        {article.article && <p className="article-snippet mb-1">{article.article}</p>}
        <div className="d-flex align-items-center gap-2">
          <span className="article-time">{relativeTime(article.publishedAt)}</span>
          {article.mentions > 1 && (
            <span className="article-mentions">· {article.mentions} sources</span>
          )}
          <button className="btn btn-link article-detail-link p-0 ms-auto" onClick={onOpen}>
            details
          </button>
        </div>
      </div>
      {article.imageUrl && (
        <img
          src={article.imageUrl}
          alt=""
          className="article-thumb flex-shrink-0"
          loading="lazy"
          onError={(e) => {
            // Some feeds advertise images that 404 or hotlink-block; drop the element rather
            // than leave a broken-image icon in the feed.
            (e.currentTarget as HTMLImageElement).style.display = "none";
          }}
        />
      )}
    </article>
  );
}
