import type { Retest } from "../../shared/flow";

// 更早的记录可能没有保存题面，缺少快照时不根据当前题库猜测当时的选项。
export default function RecordedChoice({ question, answer }: { question?: Retest; answer: number }) {
  const value = question?.options?.[answer];
  if (value === undefined) return null;
  return <p>当时选了第 {answer + 1} 项 <code className="recorded-choice">{value}</code></p>;
}
