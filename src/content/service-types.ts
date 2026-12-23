import type { PartConfig, PartKind } from "@/engine/types";

export const SERVICE_GROUPS = [
  { id: "edge", name: "Edge and routing", purpose: "Get users to the right place, fast" },
  { id: "security", name: "Security", purpose: "Keep attackers and mistakes out" },
  { id: "compute", name: "Compute", purpose: "Run your code" },
  { id: "data", name: "Data", purpose: "Remember things, and find them again" },
  { id: "messaging", name: "Messaging", purpose: "Let parts work without waiting for each other" },
  { id: "media", name: "Media and AI", purpose: "Prepare video and personalise it" },
  { id: "observe", name: "Observability", purpose: "See what is going on" },
] as const;
export type ServiceGroup = (typeof SERVICE_GROUPS)[number]["id"];

/** Names and logos the learner sees: AWS, or the best-known tool outside AWS (not always open source). */
export type Skin = "aws" | "open";

export interface ServiceFace {
  name: string;
  short: string;
  /** File in public/icons, or null when no logo exists. */
  icon: string | null;
}

export interface Lore {
  /** One line to remember it by. */
  tagline: string;
  solves: string;
  analogy: string;
  how: string[];
  useWhen: string[];
  avoidWhen: string[];
  mistake: string;
}

export interface Service {
  id: string;
  group: ServiceGroup;
  /** Null: explained on its own page, but has no effect on traffic so cannot be placed. */
  kind: PartKind | null;
  aws: ServiceFace;
  open: ServiceFace;
  config?: Partial<PartConfig>;
  /** Null for the plain building blocks (users, workers) that are not products to learn. */
  lore: Lore | null;
}
