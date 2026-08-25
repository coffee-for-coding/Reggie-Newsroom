import type { Category } from "../types.js";
import { categoryColor } from "../categoryColors.js";

export default function CategoryPanel({
  categories,
  selected,
  onSelect,
}: {
  categories: Category[];
  selected: string | null;
  onSelect: (slug: string | null) => void;
}) {
  return (
    <div className="category-panel">
      <div className="section-title">Categories to cover</div>
      <span className={`category-chip${selected === null ? " enabled" : ""}`} onClick={() => onSelect(null)}>
        All
      </span>
      {categories.map((c) => {
        const color = categoryColor(c.slug);
        const active = selected === c.slug;
        return (
          <span
            key={c.slug}
            className={`category-chip${active ? " enabled" : ""}`}
            style={active ? { borderColor: color, color, background: `${color}1a` } : undefined}
            onClick={() => onSelect(active ? null : c.slug)}
          >
            <span className="chip-dot" style={{ background: color }} />
            {c.label}
          </span>
        );
      })}
    </div>
  );
}
