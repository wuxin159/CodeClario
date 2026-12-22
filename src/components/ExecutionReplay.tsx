import { useSourceLines } from "../hooks/useSourceLines";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import type { Language, RunResult } from "../../shared/curriculum";
import { useScenePlayback } from "../hooks/useScenePlayback";
import {useReducedMotion} from "../hooks/useReducedMotion";
import SelectControl from "./SelectControl";
import ExecutionDiagram from "./ExecutionDiagram";
import {useBriefMotion} from "../hooks/useBriefMotion";
import { whileComparison } from "../../shared/whileEvidence";

export default function ExecutionReplay({
  language,
  result,
  code,
  stale,
  focus,
  context,
  onViewedStep,
  showWhileComparison = false,
  diagnosticInput,
}: {
  result: Pick<RunResult, "id" | "trace"> | null;
  language: Language;
  code: string;
  stale: boolean;
  focus?: { step: number; nonce: number; variable?: string };
  context: string;
  onViewedStep?: (index: number) => void;
  showWhileComparison?: boolean;
  diagnosticInput?: string;
}) {
  const lines = useSourceLines(code, language);
  const [position, setPosition] = useState(0);
  const reduced = useReducedMotion();
  const source = useRef<HTMLDivElement>(null);
  const [sourceOpen,setSourceOpen]=useState(()=>!matchMedia("(max-width:1000px)").matches);
  const sourceChoice=useRef(false);
  useEffect(()=>{
    const media=matchMedia("(max-width:1000px)");
    const resize=()=>{if(!sourceChoice.current)setSourceOpen(!media.matches);};
    media.addEventListener("change",resize);return()=>media.removeEventListener("change",resize);
  },[]);
  const trace = result?.trace;
  // 始终回放运行记录里的快照；当前草稿有改动时仅提示过期，不替换历史源码或轨迹。
  const steps = trace?.steps ?? [];
  const playback = useScenePlayback({
    sceneId: result?.id ?? "empty",
    count: Math.max(1, steps.length),
    position,
    onPosition: setPosition,
    context,
    reduced,
  });
  useEffect(() => {
    setPosition(0);
  }, [result?.id]);
  useEffect(() => {
    if (focus && steps.length) {
      setPosition(Math.max(0, Math.min(steps.length - 1, focus.step - 1)));
      playback.seek(focus.step - 1);
    }
  }, [focus?.nonce]);
  const step = steps[position],
    previous = steps[Math.max(0, position - 1)];
  const comparison = showWhileComparison ? whileComparison(code, trace, position) : null;
  const stepMotion=useBriefMotion(`${result?.id}:${position}`,540);
  useEffect(
    () => onViewedStep?.(position),
    [position, result?.id, onViewedStep],
  );
  useEffect(() => {
    // 只滚动代码框内部，避免每次执行步定位都把整页和正在阅读的 AI 讲解带走。
    const row = source.current?.querySelector<HTMLElement>(
      `[data-line="${step?.line}"]`,
    );
    const box = source.current;
    if (
      row &&
      box &&
      (row.offsetTop < box.scrollTop ||
        row.offsetTop + row.offsetHeight > box.scrollTop + box.clientHeight)
    )
      box.scrollTo({
        top: Math.max(0, row.offsetTop - box.clientHeight / 2),
        behavior: reduced ? "instant" : "smooth",
      });
  }, [step?.line, reduced,sourceOpen]);
  if (!result)
    return (
      <div className="replay-empty">
        <h3>回放你的真实执行过程</h3>
        <p>
          运行自己的代码后，在这里观察实际变量、运算、函数调用和对象关系。修改数值或循环边界，再运行就会生成新的图形。
        </p>
      </div>
    );
  if (trace?.status !== "available" || !steps.length)
    return (
      <div className="replay-empty">
        <h3>本次没有可用回放</h3>
        <p>{trace?.reason ?? "此运行未采集到轨迹。"}</p>
        <small>
          采集范围因语言和语法而异；没有取得状态时，普通运行结果仍保留，也可单独查看课程示例。
        </small>
      </div>
    );
  return (
    <div className="execution-replay" data-step-motion={stepMotion}>
      <div className="replay-provenance">
        <b>{diagnosticInput === undefined ? "学生代码 · 真实执行回放" : "额外验证 · 真实执行回放"}</b>
        <small>{diagnosticInput === undefined ? "绑定本次代码与标准输入" : `输入 ${diagnosticInput} · 不计成绩`}</small>
      </div>
      {comparison && <div className="while-comparison" aria-label="本步循环条件">{comparison.afterLoop&&<span>退出循环后</span>}<code>i = {comparison.i}</code><code>n = {comparison.n}</code><strong><code>{comparison.i} {comparison.op} {comparison.n}</code> {comparison.holds ? "成立" : "不成立"}</strong></div>}
      {stale && (
        <p className="flow-stale">当前编辑内容已变化，此处为旧版本快照。</p>
      )}
      {trace.truncated && (
        <p className="flow-stale">
          仅保留前{steps.length}个事件，后续已截断；不据此判断最终值和完整次数。
        </p>
      )}
      <div className="replay-controls">
        <button
          aria-label="回放上一步"
          disabled={position === 0}
          onClick={() => playback.move(position - 1)}
        >
          <ChevronLeft size={16} />
        </button>
        <button
          aria-label={playback.playing ? "暂停真实回放" : "播放真实回放"}
          onClick={playback.toggle}
        >
          {playback.playing ? <Pause size={16} /> : <Play size={16} />}
        </button>
        <button
          aria-label="回放下一步"
          disabled={position >= steps.length - 1}
          onClick={() => playback.move(position + 1)}
        >
          <ChevronRight size={16} />
        </button>
        <span>
          {position + 1} / {steps.length}
        </span>
        <SelectControl label="真实回放速度" compact value={String(playback.speed)} onValueChange={value=>playback.setSpeed(Number(value))} options={[0.5,1,2,4].map(v=>({value:String(v),label:`${v}×`}))}/>
      </div>
      <input
        type="range"
        aria-label="真实回放进度"
        min={0}
        max={steps.length - 1}
        step={0.01}
        value={playback.time}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
            e.preventDefault();
            playback.seek(
              e.key === "ArrowRight"
                ? Math.min(steps.length - 1, Math.floor(playback.time) + 1)
                : Math.max(0, Math.ceil(playback.time) - 1),
            );
          }
        }}
        onChange={(e) => playback.seek(Number(e.target.value))}
      />
      <p className="replay-step-caption">
        第{step.line}行 ·{" "}
        {step.event === "line"
          ? "即将执行（下方是执行前状态）"
          : step.event === "return"
            ? "作用域执行结束"
            : "捕获到异常事件"}
        <button className="replay-source-toggle" aria-expanded={sourceOpen} onClick={()=>{sourceChoice.current=true;setSourceOpen(v=>!v);}}>{sourceOpen?"收起代码":"显示本次代码"}</button>
      </p>
      {!sourceOpen&&<pre className="replay-current-line">{lines[step.line-1]}</pre>}
      {trace.notice && (
        <details className="trace-provenance">
          <summary>这份回放怎样采集</summary>
          <p>{trace.notice}</p>
        </details>
      )}
      <div className={`replay-stage ${sourceOpen?"":"source-collapsed"}`}>
        {sourceOpen&&<div className="replay-source" ref={source}>
          {lines.map((line, i) => (
            <div
              key={i}
              data-line={i + 1}
              className={step.line === i + 1 ? "active" : ""}
            >
              <span>{i + 1}</span>
              <code>{line || " "}</code>
            </div>
          ))}
        </div>}

        <ExecutionDiagram
          steps={steps}
          position={position}
          code={code}
          phase={playback.time - Math.floor(playback.time)}
          moving={playback.moving}
          focusedVariable={focus?.variable}
        />
      </div>
    </div>
  );
}
