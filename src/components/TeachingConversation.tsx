import DecisionEvidence from "./DecisionEvidence";
import SourceBlock from "./SourceBlock";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  LoaderCircle,
  LocateFixed,
  Send,
  Settings2,
  Square,
  X,
  ImagePlus,
} from "lucide-react";
import type { Lesson } from "../../shared/curriculum";
import type { TeachingDecision, TeachingViewContext, TeachingConversationEvent } from "../../shared/flow";
import { teachingPlan } from "../../shared/teaching";
import { lessonFoundation } from "../../shared/lessonFoundations";
import { lessonIntroduction } from "../../shared/lessonIntroduction";
import { readyForPrediction } from "../../shared/teachingSequence";
import type { TeachingFlow } from "../hooks/useTeachingFlow";
import type { Missions } from "../hooks/useMissions";
import { useTeachingConversation } from "../hooks/useTeachingConversation";
import TeachingText from "./TeachingText";
import AIConnection from "./AIConnection";
import ScreenshotQuestion from "./ScreenshotQuestion";
import { captureQuestion, mergeQuestionDraft, questionContext, type TeachingQuestionRequest } from "./teachingQuestion";
import { revisionHint } from "../revisionHint";
import type { DiagnosticObservation } from "../../shared/diagnostics";
import { teachingProgressText } from "../../shared/teachingProgress";
import { teachingSummary } from "../../shared/flow";

export function currentTeachingEvents(events: TeachingConversationEvent[], taskId?: string) {
  const currentDecision = events.filter(e => e.kind === "decision" && e.taskId === taskId).at(-1);
  const recentIds = new Set(events.slice(-2).map(e => e.id));
  return events.filter(e => recentIds.has(e.id) || e.id === currentDecision?.id);
}

export default function TeachingConversation({
  lesson,
  flow: f,
  missions: m,
  userId,
  onRun,
  onFocus,
  onHome,
  onRequireAuth,
  onFlush,
  courseReview,
  running = false,
  viewContext,
  onCompose,
  compact = false,
  questionRequest,
  remediation,
  remediationKey,
  onDiagnosticReplay,
  onRead,
}: {
  lesson: Lesson;
  onRead: (index:number)=>void;
  flow: TeachingFlow;
  missions: Missions;
  userId?: string;
  onRun: () => void;
  onFocus: (focus: NonNullable<TeachingDecision["focus"]>,source?:HTMLElement) => void;
  onHome: () => void;
  onRequireAuth: () => void;
  onFlush: () => Promise<unknown>;
  courseReview: ReactNode;
  running?: boolean;
  viewContext?: TeachingViewContext;
  onCompose?: () => void;
  compact?: boolean;
  questionRequest?: TeachingQuestionRequest;
  remediation?:ReactNode;
  remediationKey?:string;
  onDiagnosticReplay?: (item: DiagnosticObservation) => void;
}) {
  const history = useTeachingConversation(userId, lesson.id, f.task?.updatedAt),
    [text, setText] = useState(""),
    [asQuestion, setAsQuestion] = useState(false),
    [choice, setChoice] = useState<number | null>(null),
    [saving, setSaving] = useState(false),
    [localError, setLocalError] = useState(""),
    [settings, setSettings] = useState(false),
    [imageOpen,setImageOpen] = useState(false),
    [expandedHistory, setExpandedHistory] = useState(false),
    bottom = useRef<HTMLDivElement>(null),
    scroll = useRef<HTMLDivElement>(null),
    nearBottom = useRef(true),
    manualScroll = useRef(false);
  const container = useRef<HTMLElement>(null),
    [mobileHeight, setMobileHeight] = useState<number>();
  const [questionReference, setQuestionReference] = useState<TeachingQuestionRequest>();
  const automaticDraft = useRef("");
  const draftTouched = useRef(false);
  useEffect(() => {
    if (!questionRequest) return;
    const captured = captureQuestion(questionRequest), previousAutomatic = automaticDraft.current, edited = draftTouched.current;
    // 引用和正文分别保存；保留手写内容，但再次点选会明确更新引用卡片。
    setQuestionReference(captured);
    setText(current => mergeQuestionDraft(current, previousAutomatic, captured.text, edited));
    automaticDraft.current = captured.text;
    draftTouched.current = edited && Boolean(text.trim());
    setAsQuestion(true);
    container.current?.querySelector<HTMLTextAreaElement>("textarea")?.focus({ preventScroll: true });
  }, [questionRequest?.nonce]);
  useLayoutEffect(() => {
    if (compact) { setMobileHeight(undefined); return; }
    const node = container.current;
    if (!node) return;
    const measure = () => {
      const top = node.getBoundingClientRect().top + window.scrollY;
      const height =
        window.innerWidth <= 760
          ? Math.max(320, Math.min(560, window.innerHeight - top - 16))
          : undefined;
      setMobileHeight((previous) => (previous === height ? previous : height));
    };
    measure();
    window.addEventListener("resize", measure);
    const observer = new ResizeObserver(measure);
    if (node.parentElement) observer.observe(node.parentElement);
    return () => {
      window.removeEventListener("resize", measure);
      observer.disconnect();
    };
  }, [lesson.id, compact]);
  const [pendingReply, setPendingReply] = useState<{
    text: string;
    kind: string;
    value: string;
  } | null>(null);
  const task = f.task,
    d = task?.decision,
    plan = teachingPlan(lesson),
    mission = m.active?.lessonId === lesson.id ? m.active : null;
  const canAdvance = !!mission && !!m.progress?.canAdvance && !f.stale;
  const focusOnEdit = !f.stale && revisionHint(task);
  const retryPlan = canAdvance && !!m.error && !localError && !f.error && !history.error;
  const needsAIForCheck = !!task?.practicePassed && !f.stale && !canAdvance && !f.configured;
  const advance = async () => {
    if (!f.configured) { setSettings(true); return; }
    await onFlush();
    if (await m.advance()) onHome();
  };
  const predicting =
    !!task && readyForPrediction(task) &&
    !questionReference &&
    !asQuestion &&
    !f.stale &&
    d?.responseMode === "prediction" &&
    !task?.attemptId;
  const reviewFallback =
    !!mission &&
    !!task?.practicePassed &&
    !!m.progress?.reviewFallback &&
    !m.progress?.canAdvance;
  // 样例通过后允许主动进入独立检验，避免只能等待老师结束追问。
  const readyForCheck = !!task?.practicePassed && !!task.attemptId &&
    !f.stale && !canAdvance && !reviewFallback && !task.retest &&
    task.retestAvailable !== false && !needsAIForCheck;
  const latestDecisionEvent = history.events
    .filter((e) => e.kind === "decision")
    .at(-1);
  const currentDecisionInHistory = d && latestDecisionEvent?.taskId === task?.id &&
    JSON.stringify(latestDecisionEvent?.payload) === JSON.stringify(teachingSummary(d));
  const pendingDecision = d && !f.stale && !currentDecisionInHistory;
  // 首屏聚焦最近的教学动作；完整历史仍可展开，原有证据与记录不裁剪。
  const visibleEvents = compact && !expandedHistory
    ? currentTeachingEvents(history.events, task?.id)
    : history.events;
  useEffect(()=>setExpandedHistory(false),[lesson.id]);
  useEffect(() => {
    setAsQuestion(false);
    setChoice(null);
  }, [task?.id, task?.retest?.id, d?.question]);
  useEffect(() => {
    const timeline = scroll.current;
    if (!timeline || !nearBottom.current) return;
    const replies = timeline.querySelectorAll<HTMLElement>(
      ":scope > .teacher-message, :scope > .remediation-suggestion",
    );
    const latest = replies[replies.length - 1];
    // New teaching starts at its first sentence; the outer editor never jumps.
    const top =
      !f.busy && !f.error && latest
        ? latest.getBoundingClientRect().top -
          timeline.getBoundingClientRect().top +
          timeline.scrollTop -
          12
        : timeline.scrollHeight;
    manualScroll.current = false;
    timeline.scrollTo({ top: Math.max(0, top), behavior: "auto" });
  }, [history.events.length, f.busy, task?.updatedAt,remediationKey]);
  useEffect(() => {
    if (
      pendingReply &&
      history.events.some(
        (e) =>
          ["prediction", "prediction_reply", "discussion", "answer"].includes(
            e.kind,
          ) &&
          String((e.payload as any)?.value ?? (e.payload as any)?.answer) ===
            pendingReply.value,
      )
    )
      setPendingReply(null);
  }, [history.events, pendingReply]);
  const safe = async (action: () => Promise<unknown>) => {
    onCompose?.();
    nearBottom.current = true;
    manualScroll.current = false;
    setSaving(true);
    setLocalError("");
    try {
      await action();
    } catch (e) {
      setLocalError((e as Error).message);
    } finally {
      setSaving(false);
      void history.refresh();
    }
  };
  const renderDecision = (decision: TeachingDecision, current: boolean) => (
    <>
      {decision.introduction && (
        <p className="teacher-purpose">
          <b>为什么学这一节</b>
          {decision.introduction.why}
        </p>
      )}
      <div className="teacher-prose">
        <TeachingText language={lesson.language} text={decision.summary} />
      </div>
      {decision.question && !decision.summary.includes(decision.question) && (
        current && (focusOnEdit || readyForCheck || canAdvance || reviewFallback || task?.retest) ?
          <details className="teacher-extension" key={decision.question}>
            <summary>{focusOnEdit ? "查看修改提示（可选）" : "拓展思考（选读）"}</summary>
            <p className="teacher-question">{decision.question}</p>
          </details> : <p className="teacher-question">{decision.question}</p>
      )}
      {decision.hypothesis && (
        <p className="teacher-hypothesis">待确认：{decision.hypothesis}</p>
      )}
      {current && decision.focus && !f.stale && (
        <button
          className="teacher-inline-action"
          onClick={event => onFocus(decision.focus!,event.currentTarget)}
        >
          <LocateFixed size={14} />
          {decision.focus.source === "execution"
            ? `看第${decision.focus.step}步的实际状态`
            : "打开对应动画"}
          <ArrowRight size={13} />
        </button>
      )}
      <DecisionEvidence lessonId={lesson.id} decision={decision} onRead={onRead}/>
      {!!decision.toolTrace?.length&&<details className="teacher-tool-evidence"><summary>工具记录 · {decision.toolTrace.length} 次</summary>{decision.toolTrace.map((t,i)=><p key={i}>{t.automatic?"自动检索":"AI 调用"} · {t.label}{t.ok?"（已完成）":"（本次未完成）"}</p>)}</details>}
      {decision.diagnostics?.map(item=><div className="teacher-diagnostic" key={item.id}>
        <b>额外验证 · 不计成绩</b><p>{item.reason}</p>
        <small>{item.title} · {item.reused?"已记录结果":"真实运行"}</small>
        <pre>输入 {item.input}</pre><pre>实际输出 {item.stdout||"（无标准输出）"}</pre><pre>预期输出 {item.expected}</pre>
        {item.stderr&&<p>{item.stderr}</p>}
        <small>{item.matches===null?"本次执行未正常结束":item.matches?"这个输入符合任务要求":"这个输入仍不符合任务要求"}</small>
        {current && !f.stale && item.trace?.status === "available" && onDiagnosticReplay && <button type="button" className="teacher-inline-action" onClick={()=>onDiagnosticReplay(item)}>回放这次验证 <ArrowRight size={13}/></button>}
      </div>)}
    </>
  );
  return (
    <section
      ref={container}
      style={mobileHeight ? { height: mobileHeight } : undefined}
      id="current-teaching-task"
      className={`task-stage teaching-conversation ${compact ? "compact-teaching" : ""}`}
      aria-label="AI教学对话"
    >
      <header className="teacher-header">
        <div>
          <img src="/brand/mark-gradient.png" alt="" />
          <span>
            <b>{d?.provider === "program" ? "运行提示" : !f.loading && !f.configured && !d ? "课程引导" : "AI 老师"}</b>
            <small>
              {!f.enabled
                ? "主动讲解已暂停"
                : f.busy
                  ? "正在处理本次提问"
                  : running
                    ? "等待真实运行结果"
                    : canAdvance ? "已验证，仍可继续问"
                    : focusOnEdit ? "修改代码后再运行"
                    : readyForCheck ? "样例通过，可以开始理解检验"
                    : task?.retest || reviewFallback ? "核对本次理解"
                    : d?.question
                      ? "先聊清楚，再动手"
                      : "一起读懂这段代码"}
            </small>
          </span>
        </div>
        <div className="teacher-header-tools">
        {userId&&<button className="teacher-image-toggle" aria-label="截图提问" aria-expanded={imageOpen} onClick={()=>{setImageOpen(v=>!v);setSettings(false);}}><ImagePlus size={16}/><span>截图</span></button>}
        {!imageOpen && compact && history.events.length > 2 && <button className="teacher-history-toggle" aria-label={expandedHistory ? "聚焦当前步骤" : "回看教学过程"} aria-expanded={expandedHistory} onClick={()=>setExpandedHistory(v=>!v)}>{expandedHistory ? "聚焦当前" : "教学记录"}</button>}
        <button
          aria-label="教学设置"
          aria-expanded={settings}
          onClick={() => {setImageOpen(false);setSettings(!settings);}}
        >
          <Settings2 size={16} />
        </button>
        </div>
      </header>
      {imageOpen&&userId?<ScreenshotQuestion key={`${userId}:${lesson.id}`} lesson={lesson} userId={userId} configured={f.configured} onConnect={()=>{setImageOpen(false);setSettings(true);}} onClose={()=>setImageOpen(false)}/>:<>
      {settings && (
        <div className="teacher-settings">
          <label>
            <input
              type="checkbox"
              checked={f.enabled}
              onChange={(e) => f.toggleEnabled(e.target.checked)}
            />
            打开课程和运行后主动讲解
          </label>
          <AIConnection
            userId={userId}
            onRequireAuth={onRequireAuth}
            onSaved={() => {
              f.setConfigured(true);
              void m.refresh();
            }}
          />
          <button onClick={() => void safe(() => f.enter())}>刷新对话</button>
          {!mission && (
            <button
              disabled={m.busy}
              onClick={() =>
                void safe(async () => {
                  await onFlush();
                  if (await m.adopt(lesson.id)) await f.enter();
                })
              }
            >
              设为当前学习课程
            </button>
          )}
        </div>
      )}
      <div
        className="teacher-timeline"
        ref={scroll}
        onWheel={() => {
          manualScroll.current = true;
        }}
        onTouchStart={() => {
          manualScroll.current = true;
        }}
        onPointerDown={() => {
          manualScroll.current = true;
        }}
        onKeyDown={(e) => {
          if (
            [
              "ArrowUp",
              "ArrowDown",
              "PageUp",
              "PageDown",
              "Home",
              "End",
            ].includes(e.key)
          )
            manualScroll.current = true;
        }}
        onScroll={() => {
          if (!manualScroll.current) return;
          const n = scroll.current;
          if (n)
            nearBottom.current =
              n.scrollHeight - n.scrollTop - n.clientHeight < 90;
        }}
      >
        <div className="teacher-course-marker">
          <BookOpen size={13} />
          {lesson.title}
        </div>
        {history.before && (!compact || expandedHistory) && (
          <button
            className="teacher-earlier"
            onClick={() => {
              nearBottom.current = false;
              void history.earlier();
            }}
          >
            查看更早的教学对话
          </button>
        )}
        {(f.loading || m.loading) && (
          <div className="teacher-thinking" role="status">
            <LoaderCircle size={16} className="spin" />
            正在恢复这节课的对话…
          </div>
        )}
        {!f.loading && !f.configured && !history.events.length && (
          <article className="teacher-message course-note">
            <span>从这里开始</span>
            <p className="teacher-purpose"><b>为什么学这一节</b>{lessonIntroduction(lesson).why}</p>
            <b>先弄懂一个基础</b>
            <p>{lessonFoundation(lesson)}</p>
            <p><b>先观察</b>{lessonIntroduction(lesson).firstStep}</p>
            <p>
              建议先了解：{plan.prerequisites.join("、")}
              。连接AI后，老师会先讲基础，再逐步提问；你也可以先看演示。
            </p>
            <button onClick={() => setSettings(true)}>连接AI老师</button>
          </article>
        )}
        {!f.loading && !f.configured && history.events.length > 0 && (
          <p className="teacher-context-note">代码与运行记录已保留。<button onClick={()=>setSettings(true)}>连接AI，继续针对性讲解</button></p>
        )}
        {!f.loading && f.configured && !f.enabled && !history.events.length && (
          <article className="teacher-message course-note">
            <p>主动讲解已暂停。你可以先看动画、运行代码，或在这里提出问题。</p>
            <button
              onClick={() => {
                f.toggleEnabled(true);
              }}
            >
              让AI带我开始
            </button>
          </article>
        )}
        {visibleEvents.map((event) => {
          const payload = event.payload as any,
            current =
              event.taskId === task?.id &&
              !f.stale &&
              (event.kind !== "decision" ||
                (currentDecisionInHistory && event.id === latestDecisionEvent?.id));
          if (event.kind === "decision")
            return (
              <article
                className={`teacher-message ${current ? "" : "earlier-version"}`}
                key={event.id}
              >
                <span>{payload.provider === "program" ? "运行提示" : current ? "AI老师" : "AI老师 · 较早讲解"}</span>
                {renderDecision(current && d ? d : payload, Boolean(current))}
              </article>
            );
          if (event.kind === "prediction" && payload.spoken)
            return (
              <article className="teacher-run-note" key={event.id}>
                <span>已记录的输出预期</span>
                <pre>{payload.value || "（无输出）"}</pre>
              </article>
            );
          if (
            ["answer", "discussion", "prediction_reply", "prediction"].includes(
              event.kind,
            )
          )
            return (
              <article className="student-message" key={event.id}>
                <span>{event.kind === "prediction" ? "我的预期" : "我"}</span>
                <p>
                  {event.kind === "prediction"
                    ? payload.value || "（无输出）"
                    : payload.answer}
                </p>
                {payload.viewContext && (
                  <small>
                    {payload.viewContext.kind === "lesson"
                      ? "课程动画"
                      : payload.viewContext.kind === "experiment"
                        ? "错误实验"
                        : "真实执行"}{" "}
                    · 第{payload.viewContext.stepIndex + 1}步
                  </small>
                )}
              </article>
            );
          if (event.kind === "experiment")
            return (
              <article className="teacher-run-note" key={event.id}>
                <span>
                  错误实验 ·{" "}
                  {payload.status === "success" ? "真实运行" : "本次遇到错误"}
                </span>
                <pre>
                  {String(payload.stdout || "（无标准输出）").slice(0, 240)}
                </pre>
              </article>
            );
          if (event.kind === "run")
            return (
              <article className="teacher-run-note" key={event.id}>
                <span>
                  {payload.result?.passed ? (
                    <Check size={13} />
                  ) : (
                    <ArrowRight size={13} />
                  )}
                  真实运行{payload.result?.passed ? " · 样例通过" : ""}
                </span>
                <pre>{payload.result?.stdout || "（无标准输出）"}</pre>
                {payload.comparison && (
                  <p>
                    预期 {payload.comparison.predicted || "无输出"} · 实际{" "}
                    {payload.comparison.actual ?? "暂不能核对"}
                  </p>
                )}
              </article>
            );
          if (event.kind === "retest")
            return (
              <article className="teacher-run-note" key={event.id}>
                <span>
                  {payload.correct
                    ? payload.corrected
                      ? "已订正 · 参考过解析"
                      : payload.assisted
                        ? "AI辅助后通过"
                        : payload.repeated
                          ? "重复例题回顾"
                          : "独立理解检验通过"
                    : "这次作答还需复核"}
                </span>
                <p>{payload.explanation}</p>
                {(payload.question ||
                  (event.taskId === task?.id && task?.retest)) && (
                  <details className="teacher-past-check">
                    <summary>查看当时的小例子</summary>
                    <p>{(payload.question ?? task?.retest).prompt}</p>
                    {(payload.question ?? task?.retest).code && <SourceBlock language={lesson.language} code={(payload.question ?? task?.retest).code} />}
                  </details>
                )}
              </article>
            );
          return null;
        })}
        {pendingReply && (
          <article className="student-message">
            <span>我 · 正在发送</span>
            <p>{pendingReply.text}</p>
          </article>
        )}
        {pendingDecision && (
          <article className="teacher-message">
            <span>{d.provider === "program" ? "运行提示" : "AI老师"}</span>
            {renderDecision(d, true)}
          </article>
        )}
        {task?.retest && task.practicePassed && !f.stale && (lesson.topic === "while" || !task.retestResult?.correct) && (
          <article
            className="teacher-message teacher-check"
            id="current-migration-check"
            tabIndex={-1}
          >
            <span>{task.retestCorrection ? "回到刚才的错题" : "换个小例子"}</span>
            {task.retestCorrection ? (
              <small>这道题以前答过，也看过解析。这次保留为订正和辅助作答，不算新的独立检验。</small>
            ) : task.retestAssisted && (
              <small>已接受AI讲解，这次按辅助作答记录。</small>
            )}
            <p>{task.retest.prompt}</p>
            {task.retest.code && <SourceBlock language={lesson.language} code={task.retest.code} />}
            <div className="teacher-answer-options">
              {task.retest.options.map((option, i) => (
                <button
                  key={i}
                  className={
                    (choice ?? task.retestResult?.answer) === i
                      ? "selected"
                      : ""
                  }
                  aria-pressed={(choice ?? task.retestResult?.answer) === i}
                  disabled={f.busy || f.retestBusy || saving || !!task.retestResult?.correct}
                  onClick={() => setChoice(i)}
                >
                  {option}
                </button>
              ))}
            </div>
            {!task.retestResult?.correct && (
              <button
                className="teacher-inline-action"
                disabled={
                  choice === null ||
                  saving ||
                  f.busy ||
                  f.retestBusy ||
                  choice === task.retestResult?.answer
                }
                onClick={() => void safe(() => f.submitRetest(choice!))}
              >
                {task.retestResult || task.retestCorrection ? "订正这个问题" : "回答这个问题"}
                <ArrowRight size={13} />
              </button>
            )}
            {task.retestResult && (
              <p role="status">
                {task.retestResult.correct
                  ? task.retestResult.assisted
                    ? "这次在AI讲解后答对，按辅助作答记录。"
                    : task.retestResult.corrected
                      ? "已经订正，解析帮助过这次作答。"
                      : "这次独立作答正确。"
                  : "还不一致，可以参考说明后再试。"}{" "}
                {task.retestResult.explanation}
              </p>
            )}
          </article>
        )}
        {reviewFallback && !f.stale && (
          <article className="teacher-message teacher-check">
            <span>核对一下理解</span>
            {courseReview}
          </article>
        )}
        {canAdvance &&
          !f.busy &&
          !pendingReply && (
            <article className="teacher-message teacher-complete">
              <p>这次运行和理解检查的记录已齐，可以继续下一项。</p>
              <button
                className="teacher-inline-action"
                disabled={m.busy || f.busy || saving}
                onClick={() => void safe(advance)}
              >
                {m.busy ? "AI正在安排…" : f.configured ? "让AI安排下一项" : "连接AI，安排下一项"}
                <ArrowRight size={14} />
              </button>
            </article>
          )}
        {f.stale && (
          <p className="teacher-context-note">
            代码已修改。上面的分析对应修改前的版本，运行后会根据新结果继续。
          </p>
        )}
        {(f.busy || running) && (
          <div className="teacher-thinking" role="status">
            <i />
            <i />
            <i />
            {running ? "正在运行你的代码…" : teachingProgressText(f.progress)}
          </div>
        )}
        {(localError || f.error || history.error || m.error) && (
          <div className="teacher-error" role="alert">
            {localError || f.error || history.error || m.error}
            <button
              disabled={f.busy || m.busy || saving}
              onClick={() => {
                if (!f.configured) { setSettings(true); return; }
                if (retryPlan) return void safe(advance);
                // 讨论失败后复用原请求和固定引用，不能退回入口分析而丢掉问题上下文。
                void safe(() => f.error || (task?.attemptId && !f.stale) ? f.retry() : f.enter());
              }}
            >
              {f.configured ? retryPlan ? "重新安排下一项" : "重试" : "连接AI后继续"}
            </button>
            {retryPlan && <button disabled={m.busy || saving} onClick={onHome}>查看今日安排</button>}
          </div>
        )}
        {remediation}
        <div ref={bottom} />
      </div>
      <div className="teacher-composer">
        {questionReference ? <div className="teacher-question-reference"><span><small>本次提问引用{questionReference.details ? ` · ${questionReference.details}` : ""}</small><b>{questionReference.label}</b></span><button type="button" aria-label="取消步骤引用" onClick={() => { const previousAutomatic = automaticDraft.current, removeAutomatic = !draftTouched.current; setQuestionReference(undefined); setText(current => removeAutomatic && current === previousAutomatic ? "" : current); automaticDraft.current = ""; }}><X size={15}/></button></div> : viewContext && <div className="classroom-context">当前画面 · {viewContext.kind === "lesson" ? "课程示例" : viewContext.kind === "execution" ? "真实回放" : "错误实验"} · 第 {viewContext.stepIndex + 1} 步</div>}
        {predicting && (
          <div className="teacher-reply-mode">
            预测编辑器里的代码{" "}
            <button onClick={() => setAsQuestion(true)}>我想先提问</button>
          </div>
        )}
        {!predicting && d?.responseMode === "prediction" && asQuestion && (
          <div className="teacher-reply-mode">
            先说说哪里没懂{" "}
            <button onClick={() => setAsQuestion(false)}>回答输出预测</button>
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (f.busy || saving || running || f.loading || m.loading) return;
            if (!userId) {
              onRequireAuth();
              return;
            }
            if (!text.trim()) return;
            // 连接前保留用户写好的问题和引用，避免一次无效发送。
            if (!f.configured && !predicting) { setSettings(true); return; }
            const answer = text, submittedReference = questionReference;
            const submittedContext = questionContext(submittedReference, viewContext);
            setPendingReply({
              text: answer,
              kind: predicting ? "prediction_reply" : "discussion",
              value: answer,
            });
            setText("");
            void safe(async () => {
              try {
                if (predicting) {
                  if (!(await f.replyPrediction(answer))) {
                    setPendingReply(null);
                    setText(current => current.trim() ? current : answer);
                  }
                } else if (!(await f.discuss(answer, submittedContext))) {
                  setPendingReply(null);
                  setText(current => current.trim() ? current : answer);
                } else {
                  // 较早请求完成时不能清除用户在等待期间选中的新引用。
                  setQuestionReference(current => current?.nonce === submittedReference?.nonce ? undefined : current);
                }
              } catch (error) {
                setPendingReply(null);
                setText(current => current.trim() ? current : answer);
                throw error;
              }
            });
          }}
        >
          <textarea
            onFocus={onCompose}
            aria-label="和AI老师对话"
            placeholder={
              predicting
                ? "你觉得“我的代码”会输出什么？"
                : "回答老师，或者说说哪里没懂…"
            }
            rows={2}
            maxLength={1000}
            value={text}
            onChange={(e) => { draftTouched.current = true; setText(e.target.value); }}
            onKeyDown={(e) => {
              // 中文输入法确认候选词时，回车不应发送未完成的问题。
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
          />
          {f.busy ? (
            <button type="button" aria-label="停止AI讲解" onClick={f.stop}>
              <Square size={15} />
            </button>
          ) : (
            <button
              type="submit"
              aria-label="发送给AI老师"
              disabled={
                !text.trim() || saving || running || f.loading || m.loading
              }
            >
              <Send size={17} />
            </button>
          )}
        </form>
        <div className="teacher-quick-actions">
          <button
            disabled={saving || f.busy || running}
            onClick={() => {
              if (!f.configured) { setSettings(true); return; }
              void safe(() =>
                f.discuss(
                  "先用简单的例子讲讲本节的基础知识，我还不太明白。",
                  viewContext,
                ),
              );
            }}
          >
            先讲基础
          </button>
          <button
            disabled={
              running ||
              f.replyPending ||
              saving ||
              m.busy ||
              ((canAdvance || readyForCheck) && f.busy)
            }
            onClick={canAdvance ? () => void safe(advance) : readyForCheck ? () => void safe(f.startRetest) : needsAIForCheck ? () => setSettings(true) : onRun}
          >
            {running
              ? "运行中…"
              : canAdvance
                ? m.busy
                  ? "AI正在安排…"
                  : f.configured ? "下一项学习" : "连接AI再继续"
                : readyForCheck
                  ? "开始理解检验"
                : needsAIForCheck
                  ? "连接AI，继续检验"
                  : task?.attemptId
                  ? task.practicePassed && !f.stale ? "再次运行" : "修改后再运行"
                  : "先运行看看"}
            <ArrowRight size={12} />
          </button>
        </div>
      </div>
      </>}
    </section>
  );
}
