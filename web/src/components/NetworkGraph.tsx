import { useEffect, useState } from "react";
import ForceGraph3D from "react-force-graph-3d";

interface NetworkRow {
  countryCode: string;
  countryName: string;
  headline: string;
}

const COUNTRY_NODE_COLOR = "#6ea8fe";

interface GraphNode {
  id: string;
  label: string;
  color: string;
  isTopic?: boolean;
}

export default function NetworkGraph({ topic, onClose }: { topic: string; onClose: () => void }) {
  const [rows, setRows] = useState<NetworkRow[]>([]);

  useEffect(() => {
    fetch(`/api/world/network?topic=${encodeURIComponent(topic)}`)
      .then((r) => r.json())
      .then(setRows);
  }, [topic]);

  const nodes: GraphNode[] = [
    { id: "__topic__", label: topic, color: "#f2f4f8", isTopic: true },
    ...rows.map((r) => ({ id: r.countryCode, label: r.countryName, color: COUNTRY_NODE_COLOR })),
  ];
  const links = rows.map((r) => ({ source: "__topic__", target: r.countryCode }));

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(10,13,20,0.92)",
        zIndex: 2000,
        display: "flex",
        flexDirection: "column",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "14px 20px", borderBottom: "1px solid #1c212c" }}>
        <div>
          <div className="section-title">Country network</div>
          <div style={{ color: "#f2f4f8", fontWeight: 700 }}>{topic}</div>
        </div>
        <button className="region-search button" onClick={onClose}>
          Close
        </button>
      </div>
      <div style={{ flex: 1 }}>
        <ForceGraph3D
          graphData={{ nodes, links }}
          nodeLabel={(n: object) => (n as GraphNode).label}
          nodeColor={(n: object) => (n as GraphNode).color}
          nodeVal={(n: object) => ((n as GraphNode).isTopic ? 8 : 4)}
          linkColor={() => "rgba(110,168,254,0.4)"}
          backgroundColor="#0a0d14"
        />
      </div>
    </div>
  );
}
