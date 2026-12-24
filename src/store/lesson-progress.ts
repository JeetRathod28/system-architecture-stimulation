import { parseFile, serialise, type Snapshot } from "./files";

export interface LessonProgress extends Snapshot {
  stage: number;
}

export const progressKey = (lessonId: string) => `sds:lesson:${lessonId}`;

export const serialiseProgress = ({ stage, design, traffic }: LessonProgress): string => JSON.stringify({ stage, file: serialise({ design, traffic }) });

/** Null when nothing usable was saved. The board gets the same checks as an imported file. */
export function parseProgress(text: string, stages: number): LessonProgress | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof raw !== "object" || raw === null || !("stage" in raw) || !("file" in raw)) return null;
  const { stage, file } = raw;
  if (typeof stage !== "number" || !Number.isInteger(stage) || stage < 0 || stage >= stages || typeof file !== "string") return null;
  const result = parseFile(file);
  return result.ok ? { stage, ...result.value } : null;
}
