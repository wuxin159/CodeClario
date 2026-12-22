import type { ExecutionTrace } from "./flow.ts";

const whileLine = /^while\s*(?:\(\s*i\s*(<=|<)\s*n\s*\)\s*\{?\s*|i\s*(<=|<)\s*n\s*:)\s*(?:(?:\/\/|#).*)?$/;

export function whileComparison(code: string, trace: ExecutionTrace | undefined, index: number) {
  const step = trace?.status === "available" ? trace.steps[index] : undefined;
  if (!step || step.event !== "line") return null;
  const lines = code.split("\n");
  let source = lines[step.line - 1]?.trim();
  // 只解释样板课能核对的简单比较。复杂条件和缺失的变量继续使用普通回放。
  let match = whileLine.exec(source ?? "");
  let afterLoop = false;
  const previous=trace?.steps[index-1];
  // GDB 等可能从 i++ 直接记录到循环后。只在能从源码确认是该简单循环时，展示退出后的变量。
  if (!match && previous?.event === "line" && previous.scope === step.scope
    && previous.line === step.line-2 && lines[step.line-2]?.trim() === "}"
    && /^(?:i\+\+|\+\+i|i\s*\+=\s*1);$/.test(lines[step.line-3]?.trim() ?? "")
    && /^total\s*\+=\s*i;$/.test(lines[step.line-4]?.trim() ?? "")) {
    source=lines[step.line-5]?.trim();
    if(source?.endsWith("{"))match=whileLine.exec(source);
    afterLoop=Boolean(match);
  }
  if (!match) return null;
  const { i, n } = step.values;
  const op = match[1] ?? match[2];
  if (!/^-?\d+$/.test(i ?? "") || !/^-?\d+$/.test(n ?? "")) return null;
  const left = Number(i), right = Number(n);
  if (!Number.isSafeInteger(left) || !Number.isSafeInteger(right)) return null;
  const holds = op === "<" ? left < right : left <= right;
  if(afterLoop && holds)return null;
  return { i, n, op, line: step.line, holds, afterLoop };
}

export function whileStop(code: string, trace?: ExecutionTrace) {
  if (trace?.status !== "available") return null;
  for (let index = trace.steps.length - 1; index >= 0; index--) {
    const evidence = whileComparison(code, trace, index);
    if (evidence && !evidence.holds) return { ...evidence, step: index + 1 };
  }
  return null;
}
