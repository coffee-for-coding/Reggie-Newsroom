import { useMemo, useState } from "react";
import type { CrawlProgress, WorldArticle, WorldCountry } from "../worldTypes.js";
import CrawlerLoader from "./CrawlerLoader.js";
import ArticleRow from "./ArticleRow.js";
import CountryPulse from "./CountryPulse.js";

function dedupeByHeadline(articles: WorldArticle[]): WorldArticle[] {
  const seen = new Set<string>();
  const result: WorldArticle[] = [];
  for (const a of articles) {
    const key = a.headline.trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(a);
  }
  return result;
}

function ArticleDetail({ article, onBack, onViewNetwork }: { article: WorldArticle; onBack: () => void; onViewNetwork: () => void }) {
  return (
    <div>
      <button className="btn btn-sm btn-outline-secondary mb-3" onClick={onBack}>
        <i className="bi bi-arrow-left me-1" /> Back
      </button>
      <div className="card article-detail-card">
        {article.imageUrl && <img src={article.imageUrl} alt="" className="card-img-top article-detail-img" />}
        <div className="card-body">
          {article.sourceName && <div className="article-source mb-2">{article.sourceName}</div>}
          <h5 className="card-title article-detail-title">{article.headline}</h5>
          <p className="card-text article-snippet">{article.article || "No summary provided by the source feed."}</p>

          <div className="d-flex flex-wrap gap-3 my-3 article-signal">
            <span>MENTIONS <strong>{article.mentions}</strong></span>
            <span>COVERAGE <strong>{article.coveragePct.toFixed(0)}%</strong></span>
            <span>SOCIAL <strong>{article.socialRelevancePct.toFixed(0)}%</strong></span>
          </div>

          <div className="d-flex flex-wrap gap-2">
            {article.url && (
              <a href={article.url} target="_blank" rel="noreferrer" className="btn btn-sm btn-primary">
                Read full article <i className="bi bi-box-arrow-up-right ms-1" />
              </a>
            )}
            {article.coveragePct > 0 && (
              <button className="btn btn-sm btn-outline-info" onClick={onViewNetwork}>
                <i className="bi bi-diagram-3 me-1" /> Country network
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function WorldPanel({
  country,
  articles,
  crawlProgress,
  onViewNetwork,
}: {
  country: WorldCountry | null;
  articles: WorldArticle[];
  crawlProgress: CrawlProgress | null;
  onViewNetwork: (article: WorldArticle) => void;
}) {
  const [selected, setSelected] = useState<WorldArticle | null>(null);

  const countryArticles = useMemo(
    () => dedupeByHeadline(articles.filter((a) => a.countryCode === country?.code)),
    [articles, country],
  );

  if (!country) {
    return (
      <div className="panel-empty d-flex flex-column justify-content-center align-items-center text-center h-100 p-4">
        <i className="bi bi-globe2 panel-empty-icon mb-3" />
        <p className="mb-1">Click a country on the map to load its news.</p>
        <small className="text-muted">
          Cyan = saved in News Memory · Green = freshly refreshed · Pulsing white = crawler running
        </small>
      </div>
    );
  }

  return (
    <div className="p-3">
      <CountryPulse
        countryCode={country.code}
        countryName={country.name}
        worldRegion={country.worldRegion}
        gdpUsd={country.gdpUsd}
        gdpYear={country.gdpYear}
      />

      {selected ? (
        <ArticleDetail article={selected} onBack={() => setSelected(null)} onViewNetwork={() => onViewNetwork(selected)} />
      ) : crawlProgress?.crawling ? (
        <CrawlerLoader country={country.name} progress={crawlProgress} />
      ) : countryArticles.length === 0 ? (
        <p className="text-muted">No articles found for this country's feeds.</p>
      ) : (
        <div className="article-list">
          {countryArticles.map((a) => (
            <ArticleRow key={a.id} article={a} onOpen={() => setSelected(a)} />
          ))}
        </div>
      )}
    </div>
  );
}
