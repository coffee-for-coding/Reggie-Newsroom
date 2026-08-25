import { useState } from "react";

export default function RegionSearch({ onRegionSet }: { onRegionSet: (regionId: number, regionName: string) => void }) {
  const [value, setValue] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!value.trim()) return;
    setStatus("loading");
    setError("");
    const res = await fetch("/api/region", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scope: "local", name: value.trim() }),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setError(body.error ?? "couldn't set that region");
      setStatus("error");
      return;
    }
    // The created region comes back in the response, so the caller can start polling that
    // specific run rather than guessing which region is now active.
    const region = (await res.json()) as { id: number; name: string };
    setStatus("idle");
    setValue("");
    onRegionSet(region.id, region.name);
  }

  return (
    <form className="region-search" onSubmit={submit}>
      <input
        type="text"
        placeholder="Type a city or place…"
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
      <button type="submit" disabled={status === "loading"}>
        {status === "loading" ? "Locating…" : "Set region"}
      </button>
      {status === "error" && <div className="region-search-error">{error}</div>}
    </form>
  );
}
