import type { TrafficClass } from "@/engine/types";

export const TRAFFIC_LABELS: Record<TrafficClass, string> = { read: "Reads", write: "Writes", media: "Images and video", bot: "Bots" };

/** Each kind of traffic has its own shape as well as its own colour. Drawn around 0,0. */
export function TrafficMark({ traffic }: { traffic: TrafficClass }) {
  switch (traffic) {
    case "read":
      return <circle r={4} className="fill-read" />;
    case "write":
      return <rect x={-4} y={-4} width={8} height={8} className="fill-write" />;
    case "media":
      return <path d="M-4 -5 L6 0 L-4 5 Z" className="fill-media" />;
    case "bot":
      return <path d="M-4 -4 L4 4 M4 -4 L-4 4" strokeWidth={3} strokeLinecap="round" className="stroke-bot" />;
  }
}
