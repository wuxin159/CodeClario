import { useState } from "react";
import type { RunResult } from "../../shared/curriculum";
import { whileStop } from "../../shared/whileEvidence";

export function WhilePractice({ result, code, input, onReplay, onSamples, onRetest, mayRetest, alreadyRetesting, retestBusy }: {
  result: RunResult;
  code: string;
  input: string;
  onReplay: (step: number, line: number, source: HTMLElement) => void;
  onSamples: () => void;
  onRetest: () => void;
  mayRetest: boolean;
  alreadyRetesting: boolean;
  retestBusy: boolean;
}) {
  const n = Number(input.trim());
  // 预期来自本课公开的输入契约，不能拿另一组样例的期望与本次输出比较。
  const expected = /^[+-]?\d+$/.test(input.trim()) && n >= 0 && n <= 20 ? n * (n + 1) / 2 : null;
  if (result.status !== "success") return null;
  const actual = result.stdout.trim();
  const mismatch = expected !== null && actual !== String(expected);
  const stop = mismatch ? whileStop(code, result.trace) : null;
  if (expected === null && !(mayRetest && result.passed)) return null;
  return <section className="while-practice" aria-label="本次输出对照">
    {expected !== null && <dl><div><dt>输入</dt><dd>{input.trim()}</dd></div><div><dt>实际输出</dt><dd>{actual || "无输出"}</dd></div><div><dt>预期输出</dt><dd>{expected}</dd></div></dl>}
    {mismatch && stop && <div className="while-practice-next">
      <p>看看{stop.afterLoop ? "退出循环后" : "最后一次判断时"}，<code>i</code> 和 <code>n</code> 各是多少。</p>
      <button type="button" onClick={e => onReplay(stop.step, stop.line, e.currentTarget)}>看停止那一步</button>
    </div>}
    {mismatch && !stop && <p>这次输出与题目要求不同。可以查看样例检查，再对照循环条件。</p>}
    {!mismatch && !result.passed && expected !== null && <div className="while-practice-next"><p>这组输入的输出正确，还有其他样例未通过。</p><button type="button" onClick={onSamples}>查看未通过样例</button></div>}
    {mayRetest && result.passed && <div className="while-practice-next"><p>样例已通过。换个求和范围试试。</p><button type="button" disabled={retestBusy} onClick={onRetest}>{alreadyRetesting ? "继续变式题" : "做一道变式题"}</button></div>}
  </section>;
}

export function AfterArrayReview() {
  const choices = ["下标 2 和 3", "下标 3 和 4", "下标 4 和 5"];
  const [answer, setAnswer] = useState<number | null>(null);
  return <section className="array-return-check" aria-label="回到冒泡排序">
    <b>回到冒泡排序</b>
    <p>列表有 5 项。第一轮最后一次比较哪两个下标？</p>
    <div className="array-return-options">{choices.map((label, index) => <button key={label} type="button" aria-pressed={answer === index} onClick={() => setAnswer(index)}>{label}</button>)}</div>
    {answer !== null && <p role="status">{answer === 1 ? "对，最后一项的下标是 4。现在回到代码，看看内层循环最后一次的 j 是多少。" : "先想想，从 0 编号时，最后一项的下标是多少？"}</p>}
  </section>;
}
