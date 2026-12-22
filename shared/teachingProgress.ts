export type TeachingProgress =
  | { stage: "retrieval" | "explanation" }
  | { stage: "diagnostic"; input: string };

export const teachingProgressType = "application/x-ndjson";

export function teachingProgressText(progress: TeachingProgress | null) {
  if (progress?.stage === "retrieval") return "正在查课程资料…";
  if (progress?.stage === "diagnostic") return /^[-+]?\d+$/.test(progress.input.trim())
    ? `正在试输入 ${progress.input.trim()}…` : "正在用另一组输入验证…";
  if (progress?.stage === "explanation") return "正在整理讲解…";
  return "正在准备讲解…";
}
