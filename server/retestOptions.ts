import { randomInt } from "node:crypto";

// 题库的展示顺序与正确性无关。用输出值统一排序，避免构造题目时泄露固定答案位置。
export function reviewedOptions(expected: string, wrong: string[]) {
  const options = [...new Set([...wrong, expected])].sort((a, b) =>
    a.localeCompare(b, "en", { numeric: true }),
  );
  return { options, correct: options.indexOf(expected) };
}

// 只在首次发题时调用。后续展示、订正和评分都使用任务中保存的同一份顺序。
export function shuffleOptions(options: string[]) {
  const copy = [...options];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
