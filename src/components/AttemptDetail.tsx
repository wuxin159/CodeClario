import SourceBlock from "./SourceBlock";
import RunDiff from "./RunDiff";
import type { AttemptSummary } from "../../shared/account";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, X } from "lucide-react";
import { findLesson, languageName, type RunResult } from "../../shared/curriculum";
import { executionInterruption } from "../../shared/executionFailure";

export default function AttemptDetail({
  id,
  attempts,
  userId,
  onClose,
  onOpen,
}: {
  id: string;
  attempts: AttemptSummary[];
  userId: string;
  onClose: () => void;
  onOpen: (lessonId: string) => void;
}) {
  const [data, setData] = useState<{
    code: string;
    stdin: string;
    lessonId: string;
    result: RunResult;
  } | null>(null);
  const [error, setError] = useState("");
  const closeButton = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLElement>(null);
  const [compare,setCompare] = useState(false);
  const lesson = data && findLesson(data.lessonId);
  // 只读当次保存的样例，不能用今天的参考输出去判断旧代码或自定义输入。
  const failed = data?.result.tests.find(test => !test.passed);
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/learning/attempts/${id}`, { signal: controller.signal })
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error(body.error);
        setData(body);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [id]);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    closeButton.current?.focus();
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab") {
        const controls = Array.from(dialog.current?.querySelectorAll<HTMLElement>("button:enabled,summary") ?? [])
          .filter(el=>el.getClientRects().length);
        const first=controls[0], last=controls.at(-1);
        if (first && last && document.activeElement === (e.shiftKey ? first : last)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        }
      }
    };
    window.addEventListener("keydown", handler);
    return () => {
      window.removeEventListener("keydown", handler);
      previous?.focus();
    };
  }, [onClose]);
  return (
    <div className="modal-overlay" onClick={onClose}>
      <section
        ref={dialog}
        className="attempt-detail"
        role="dialog"
        aria-modal="true"
        aria-label="运行记录详情"
        onClick={(e) => e.stopPropagation()}
      >
        <header>
          <div>
            <span className="study-eyebrow">历史快照 · 只读</span>
            <h2>{lesson?.title ?? "运行记录"}</h2>
          </div>
          <button ref={closeButton} aria-label="关闭运行详情" onClick={onClose}>
            <X size={21} />
          </button>
        </header>
        {error ? (
          <p className="study-error">{error}</p>
        ) : !data ? (
          <p>正在读取…</p>
        ) : (
          <>
            <div className="attempt-summary">
              <div>
                <strong className={data.result.passed ? "passed" : "review"}>
                  {data.result.passed ? "样例通过" : "未通过"}
                </strong>
                <span>{data.result.tests.length
                  ? `${data.result.tests.filter(t => t.passed).length}/${data.result.tests.length} 个样例通过`
                  : "没有样例结果"} · {data.result.durationMs} ms</span>
              </div>
              {lesson && <button type="button" className="attempt-return"
                onClick={() => { onClose(); onOpen(lesson.id); }}>
                回到本课继续练习 <ArrowRight size={15}/>
              </button>}
            </div>
            <p className="muted-copy">这里只展示当时的运行记录，返回课堂会保留当前草稿。</p>
            <details className="attempt-changes" onToggle={event=>setCompare(event.currentTarget.open)}>
              <summary>与本课上次运行对比</summary>
              {compare && <RunDiff current={data} language={lesson?.language} attempts={attempts} userId={userId}/>}
            </details>
            <div className="attempt-comparison">
              <section>
                <h3>{lesson && languageName(lesson.language)} 代码</h3>
                <SourceBlock className="snapshot-code" language={lesson?.language} code={data.code} />
              </section>
              <section className="attempt-io">
                <div><h3>标准输入</h3><pre>{data.stdin || "（空）"}</pre></div>
                <div><h3>实际输出</h3><pre>{data.result.stdout || "（无标准输出）"}</pre></div>
                {executionInterruption(data.result) && <p>{executionInterruption(data.result)}</p>}
                {(data.result.stderr || data.result.compileOutput) && (
                  <div className="attempt-error"><h3>错误信息</h3>
                    <pre className="study-error">{data.result.compileOutput || data.result.stderr}</pre>
                  </div>
                )}
                {failed && <div className="attempt-mismatch">
                  <h3>首个未通过的样例</h3>
                  <dl>
                    <div><dt>{lesson?.topic === "function" ? "参数" : "输入"}</dt><dd>{failed.input || "（空）"}</dd></div>
                    <div><dt>预期</dt><dd>{failed.expected || "（无输出）"}</dd></div>
                    <div><dt>实际</dt><dd>{failed.actual || "（无输出）"}</dd></div>
                  </dl>
                </div>}
              </section>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
