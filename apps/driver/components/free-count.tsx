import { confidenceLabel, type Confidence } from "@parknet/core";

export function FreeCount({ c, className = "" }: { c: Confidence; className?: string }) {
  return (
    <span className={`bay ${className}`} data-level={c.level} data-full={c.free === 0}>
      <span className="sr-only">{c.free === null ? "Güncel veri yok" : `${c.free} boş yer, ${confidenceLabel(c)}`}</span>
      <span className="paint" aria-hidden>{c.free ?? ""}</span>
    </span>
  );
}
