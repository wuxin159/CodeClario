import SourceBlock from "./SourceBlock";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import SelectControl from "./SelectControl";
import LanguageMark from "./LanguageMark";
import SelectionMarker from "./SelectionMarker";
import {useBriefMotion} from "../hooks/useBriefMotion";
import {useEvidenceCue} from "../hooks/useEvidenceCue";
import RunReceipt from "./RunReceipt";
import {RemediationSuggestion,RemediationBanner} from './RemediationNotice';
import type {Remediation} from '../hooks/useRemediation';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Code2,
  Copy,
  Lightbulb,
  LoaderCircle,
  MessageCircle,
  Play,
  RotateCcw,
  Send,
  X,
} from "lucide-react";
import {
  lessons,
  equivalentLesson,
  type Language,
  languages,
  languageVersions, sourceFileName,
  type Lesson,
  type RunResult,
} from "../../shared/curriculum";
import {
  buildScene,
  defaultSceneOptions,
  type SceneOptions,
} from "../../shared/scenes";
import {
  teachingPlan,
  studyStatus,
  type StudyRecord,
  type StudyEvent,
} from "../../shared/teaching";
import { apiRequest } from "../hooks/useLearningAccount";
import LessonVisualization from "./LessonVisualization";
import UnderstandingQuestion from "./UnderstandingQuestion";
import TeachingText from "./TeachingText";
import ExecutionReplay from "./ExecutionReplay";
import { useTeachingFlow } from "../hooks/useTeachingFlow";
import TeachingConversation from "./TeachingConversation";
import { AfterArrayReview, WhilePractice } from "./WhilePractice";
import { whileStop } from "../../shared/whileEvidence";
import type { DiagnosticObservation } from "../../shared/diagnostics";
import LiveEvidence from "./LiveEvidence";
import ErrorLab from "./ErrorLab";
import LessonGuide from "./LessonGuide";
import ConsoleResizeHandle from "./ConsoleResizeHandle";
import { captureQuestion, type TeachingQuestionRequest } from "./teachingQuestion";
import type { TeachingViewContext } from "../../shared/flow";
import { lessonIntroduction } from "../../shared/lessonIntroduction";
import type { Missions } from "../hooks/useMissions";
import { executionInterruption } from "../../shared/executionFailure";
import { replayLimitation } from "../../shared/replayCapability";

import CodeEditor from "./RecoverableEditor";
const runStatusLabel: Record<string, string> = {
  success: "执行结束",
  compile_error: "编译错误",
  compile_timeout: "编译超时",
  compile_terminated: "编译被终止",
  runtime_error: "运行错误",
  timeout: "运行超时",
  error: "执行失败",
};
type Focus = {
  sceneId: string;
  stepId: string;
  options: SceneOptions;
  label: string;
};
type Message = {
  role: "user" | "assistant";
  content: string;
  provider?: string;
  tools?: string[];
  skill?: string;
  context?: { revision?: string; focus?: Focus; focuses?: Focus[] };
};
type Props = {
  missions: Missions;
  onHome: () => void;
  onFlush: () => Promise<unknown>;
  lesson: Lesson;
  draft: string;
  savedInput: string;
  onDraft: (code: string) => void;
  onInput: (input: string) => void;
  onOpen: (id: string) => void;
  onBack: () => void;
  onRun: (r: RunResult) => void;
  onArchive: (result:RunResult,source:HTMLElement) => void;
  remediation:Remediation;
  returnedArrayReview?: string;
  onRemediate:()=>void;
  onReviewResume:()=>void;
  onReviewReturn:(complete:boolean)=>void;
  completed: string[];
  status: { runner: boolean; ai: boolean; checked: boolean };
  notify: (v: string) => void;
  userId?: string;
  onRequireAuth: () => void;
  saveStatus: "saved" | "saving" | "error" | "guest";
  onSaveRetry: () => void;
  study?: StudyRecord;
  onStudyChange: () => void;
};

export default function LearningWorkspace(p: Props) {
  const pointToEvidence=useEvidenceCue();
  const { lesson, draft, savedInput, userId, status, notify } = p;
  const staticReplayNote=replayLimitation(lesson.language,draft);
  const plan = teachingPlan(lesson);
  const languageLessons = lessons.filter((l) => l.language === lesson.language);
  const positionInCourse = languageLessons.findIndex((l) => l.id === lesson.id);
  const [pane, setPane] = useState<"lesson" | "visual" | "code" | "coach">(
    "code",
  );
  const [mode, setMode] = useState<"visual" | "code" | "replay" | "experiment">(
    () => {
      // 只恢复同账户同课程的阅读位置；不把页签偏好当作学习进度或通过证据。
      try {
        const saved=userId&&sessionStorage.getItem(`codeclario:view:${userId}:${lesson.id}`);
        if(saved==="code"||saved==="replay"||saved==="experiment")return saved;
      } catch { /* 浏览器禁用存储时仍可正常上课。 */ }
      return "visual";
    },
  );
  const [mobilePane, setMobilePane] = useState<"teach" | "code" | "observe">(mode==="code"||mode==="experiment"?"code":mode==="replay"?"observe":"teach");
  const [codeOpened, setCodeOpened] = useState(mode === "code");
  useEffect(() => { if (mode === "code") setCodeOpened(true); }, [mode]);
  useEffect(()=>{
    if(userId)try{sessionStorage.setItem(`codeclario:view:${userId}:${lesson.id}`,mode);}catch{/* 页签偏好不影响课程保存。 */}
  },[mode,userId,lesson.id]);
  const [questionRequest, setQuestionRequest] = useState<TeachingQuestionRequest>();
  function openPractice() {
    setMode("code");setPane("code");setMobilePane("code");
    // 切换面板不是新的作答。保留当前问题和进行中的讲解，避免再次请求同一道题。
    if (flow.busy || flow.replyPending || flow.loading ||
        (!flow.stale && (flow.task?.decision?.question || flow.task?.attemptId ||
          flow.task?.trigger === "practice"))) return;
    void flow.beginPractice();
  }
  useEffect(() => {
    setMobilePane(current => current === "teach" ? current :
      mode === "code" || mode === "experiment" ? "code" : "observe");
  }, [mode]);
  const [experimentView, setExperimentView] = useState<TeachingViewContext>();
  const [adopting, setAdopting] = useState(false);
  const [adoptError, setAdoptError] = useState("");
  const experimentRun = useRef<{ run: () => void }>(null);
  const [experimentOpened, setExperimentOpened] = useState(false);
  // 实验首次打开后只隐藏而不卸载，保证同课程页签来回切换时未运行的改稿仍在。
  useEffect(() => {
    if (mode === "experiment") setExperimentOpened(true);
  }, [mode]);
  const [coachTab, setCoachTab] = useState<"flow" | "chat">("flow");
  const reading = useRef<HTMLDivElement>(null);
  const [resourcesOpen, setResourcesOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [observedLine, setObservedLine] = useState(0);
  const [diagnosticReplay, setDiagnosticReplay] = useState<{ item: DiagnosticObservation; attemptId: string; stopStep?: number }>();
  useEffect(() => { if (mode !== "replay") setDiagnosticReplay(undefined); }, [mode]);
  const [observedIndex, setObservedIndex] = useState(0),
    [replayIndex, setReplayIndex] = useState(0);
  useEffect(() => {
    const closeTools = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setResourcesOpen(false);
        setChatOpen(false);
      }
    };
    window.addEventListener("keydown", closeTools);
    return () => window.removeEventListener("keydown", closeTools);
  }, []);
  const [replayFocus, setReplayFocus] = useState<{
    attemptId: string;
    step: number;
    nonce: number;
    variable?: string;
  }>();
  const flow = useTeachingFlow({
    userId,
    lessonId: lesson.id,
    code: draft,
    stdin: savedInput,
  });
  const activeMission =
    p.missions.active?.lessonId === lesson.id ? p.missions.active : null;
  useEffect(() => {
    void p.missions.refresh();
    void p.remediation.refresh();
  }, [flow.task?.updatedAt]);
  const initialAnalysis = useRef(false);
  useEffect(() => {
    if (
      !flow.loading &&
      !p.missions.loading &&
      userId &&
      !initialAnalysis.current &&
      flow.configured &&
      flow.enabled
    ) {
      initialAnalysis.current = true;
      void flow.enter();
    }
  }, [
    flow.loading,
    flow.configured,
    flow.enabled,
    p.missions.loading,
    activeMission?.id,
  ]);
  function focusEvidence(
    focus: NonNullable<import("../../shared/flow").TeachingDecision["focus"]>,
    source?:HTMLElement,
  ) {
    if (focus.source === "execution") {
      if(!result){notify('正在恢复运行记录，请稍后再定位。');return;}
      const target=result?.trace?.steps[(focus.step??0)-1];
      if(stale||!target||(focus.line&&target.line!==focus.line)){notify('这条标注与当前运行不一致，请重新运行后查看。');return;}
      setDiagnosticReplay(undefined);
      setReplayFocus({
        attemptId: result.id,
        step: focus.step!,
        variable: focus.variable,
        nonce: Date.now(),
      });
      setMode("replay");
      setPane("visual");
    } else {
      const focusedOptions = focus.options ?? defaultSceneOptions(lesson);
      const freshScene = buildScene(lesson, focusedOptions);
      const target = freshScene.steps[(focus.step ?? 0) - 1];
      if (
        !target ||
        (focus.line && focus.line !== target.line) ||
        (focus.sceneId && focus.sceneId !== freshScene.id)
      ) {
        notify("这条标注来自旧版课程演示，请重新分析后再查看。");
        return;
      }
      setOptions(focusedOptions);
      setPosition(focus.step! - 1);
      setVisualFocus((v) => v + 1);
      setMode("visual");
      setPane("visual");
    }
    setMobilePane("observe");
    requestAnimationFrame(()=>{
      if(window.innerWidth<=1000)document.getElementById('task-workbench')?.scrollIntoView({block:'start',behavior:'instant'});
      pointToEvidence(source,()=>document.querySelector<HTMLElement>(focus.source==='execution'?'.execution-replay .replay-source > .active':'.motion-source-line[aria-current="step"]')??document.querySelector<HTMLElement>('.replay-current-line,.lesson-visualization .visual-heading'));
    });
  }
  const [options, setOptions] = useState(defaultSceneOptions(lesson));
  const [position, setPosition] = useState(0);
  const [visualFocus, setVisualFocus] = useState(0);
  const scene = useMemo(
    () => buildScene(lesson, options),
    [lesson.id, options],
  );
  const [study, setStudy] = useState<StudyRecord>(p.study ?? {});
  const [result, setResult] = useState<RunResult | null>(null);
  const [runCode, setRunCode] = useState("");
  const [runInput, setRunInput] = useState("");
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState("");
  const [consoleTab, setConsoleTab] = useState<"output" | "tests" | "input">(
    "output",
  );
  const [consoleHeight,setConsoleHeight]=useState(180);
  const consoleRef=useRef<HTMLDivElement>(null);
  const [solution, setSolution] = useState(false);
  const [reset, setReset] = useState(false);
  const [menu, setMenu] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [historyReady, setHistoryReady] = useState(!userId);
  const [historyError, setHistoryError] = useState("");
  const [reloadChats, setReloadChats] = useState(0);
  const [question, setQuestion] = useState("");
  const [thinking, setThinking] = useState(false);
  const [level, setLevel] = useState(1);
  const [revision, setRevision] = useState("");
  const runController = useRef<AbortController | null>(null);
  const coachController = useRef<AbortController | null>(null);
  const live = useRef(true);
  const chatEnd = useRef<HTMLDivElement>(null);
  const reviewTarget = useRef<HTMLDivElement>(null);
  const [reviewRequest, setReviewRequest] = useState(0);
  const [extraPracticeOpen, setExtraPracticeOpen] = useState(false),
    reviewHandled = useRef(0);
  useEffect(() => {
    if (!reviewRequest || reviewHandled.current === reviewRequest) return;
    if (!extraPracticeOpen) {
      setExtraPracticeOpen(true);
      return;
    }
    reviewTarget.current?.scrollIntoView({
      block: "start",
      behavior: "smooth",
    });
    reviewTarget.current
      ?.querySelector<HTMLInputElement>("input")
      ?.focus({ preventScroll: true });
    reviewHandled.current = reviewRequest;
  }, [reviewRequest, extraPracticeOpen]);
  const stale = !!result && (draft !== runCode || savedInput !== runInput);
  const mainFocus = !stale && replayFocus?.attemptId === result?.id ? replayFocus : undefined;
  const extraReplay = mode === "replay" && !stale && diagnosticReplay?.attemptId === result?.id ? diagnosticReplay : undefined;
  const isWhile = lesson.topic === "while";
  function openDiagnosticReplay(item: DiagnosticObservation) {
    // 额外输入不能借用主运行的步骤。如果学生已改稿，就等新运行建立证据。
    if (!result || stale || flow.stale || flow.task?.attemptId !== result.id || !item.trace) {
      notify("这次验证和当前运行不一致，请先查看对应的运行结果。");
      return;
    }
    const stop = whileStop(runCode, item.trace);
    // 额外验证单独持有定位，不把另一组输入的步骤带回主运行。
    setDiagnosticReplay({ item, attemptId: result.id, stopStep: stop?.step });
    setMode("replay");setPane("visual");setMobilePane("observe");
    requestAnimationFrame(() => document.getElementById("task-workbench")?.scrollIntoView({ block: "nearest" }));
  }
  function backToCode() {
    setDiagnosticReplay(undefined);
    setMode("code");setPane("code");setMobilePane("code");
    requestAnimationFrame(() => {
      // 页签只隐藏编辑器，已有光标和撤销记录仍由 CodeMirror 保留。
      const editor = document.querySelector("#task-workbench .study-code-editor");
      editor?.scrollIntoView({ block:"nearest" });
      editor?.querySelector<HTMLElement>(".cm-content, textarea")?.focus({ preventScroll:true });
    });
  }
  const replayNote=staticReplayNote??(!stale&&result?.trace?.status==="unsupported"?result.trace.reason:undefined);
  const activeAIFocus =
    !flow.stale &&
    flow.task?.decision?.focus?.source === "execution" &&
    flow.task.attemptId === result?.id
      ? flow.task.decision.focus
      : undefined;
  useEffect(() => {
    if (result && activeAIFocus?.step && !isWhile && !extraReplay)
      setReplayFocus({
        attemptId: result.id,
        step: activeAIFocus.step,
        variable: activeAIFocus.variable,
        nonce: Date.now(),
      });
    if (
      mode !== "experiment" &&
      !isWhile && !extraReplay &&
      activeAIFocus?.step &&
      flow.task?.decision?.action === "visualize"
    ) {
      setMode("replay");
      setPane("visual");
    }
    const chosen = flow.task?.decision;
    if (
      mode !== "experiment" &&
      !flow.stale &&
      chosen?.action === "visualize" &&
      chosen.focus?.source === "lesson"
    )
      focusEvidence(chosen.focus);
  }, [flow.task?.decision, flow.stale, result?.id]);
  useEffect(() => {
    const task = flow.task;
    if (!task?.attemptId || result || running || !userId) return;
    const controller = new AbortController();
    fetch(`/api/learning/attempts/${task.attemptId}`, {
      signal: controller.signal,
    })
      .then((r) => r.json())
      .then((data) => {
        if (!controller.signal.aborted && !runController.current && data.result?.id === task.attemptId) {
          setResult(data.result);
          setRunCode(data.code);
          setRunInput(data.stdin);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [flow.task?.attemptId, result?.id, running, userId]);
  useEffect(() => {
    setStudy(p.study ?? {});
  }, [p.study]);
  useEffect(() => {
    let valid = true;
    crypto.subtle
      .digest("SHA-256", new TextEncoder().encode(draft + "\0" + savedInput))
      .then((buffer) => {
        if (valid)
          setRevision(
            Array.from(new Uint8Array(buffer))
              .map((x) => x.toString(16).padStart(2, "0"))
              .join("")
              .slice(0, 16),
          );
      });
    return () => {
      valid = false;
    };
  }, [draft, savedInput]);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      runController.current?.abort();
      coachController.current?.abort();
    };
  }, []);
  useEffect(() => {
    if (!userId) return;
    let mounted = true;
    apiRequest("/api/learning/events", {
      userId,
      lessonId: lesson.id,
      kind: "visited",
    })
      .then((r) => {
        if (mounted) {
          setStudy(r.study);
          p.onStudyChange();
        }
      })
      .catch((e) => {
        if (mounted) notify(e.message);
      });
    return () => {
      mounted = false;
    };
  }, [userId, lesson.id]);
  useEffect(() => {
    if (!userId) {
      setHistoryReady(true);
      return;
    }
    const controller = new AbortController();
    setHistoryReady(false);
    setHistoryError("");
    fetch(`/api/learning/messages/${lesson.id}`, { signal: controller.signal })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok || data.userId !== userId)
          throw new Error(data.error || "对话加载失败。");
        setMessages(data.messages);
        setHistoryReady(true);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setHistoryError(e.message);
      });
    return () => controller.abort();
  }, [userId, lesson.id, reloadChats]);
  useEffect(() => {
    if (messages.length || thinking)
      chatEnd.current?.scrollIntoView({ block: "nearest" });
  }, [messages, thinking]);
  const changeOptions = (next: SceneOptions) => {
    setOptions(next);
    setPosition(0);
  };
  async function submitQuestion(kind: "prediction" | "review", answer: number) {
    if (!userId) {
      p.onRequireAuth();
      return;
    }
    const data = await apiRequest("/api/learning/events", {
      userId,
      lessonId: lesson.id,
      kind,
      answer,
    } satisfies StudyEvent & { userId: string });
    if (!live.current) return;
    setStudy(data.study);
    void p.missions.refresh();
    p.onStudyChange();
    void p.remediation.refresh();
    void flow.onStudy();
  }
  async function run(showAnimation = false) {
    if (running || runController.current || flow.replyPending || flow.retestBusy) return;
    if (!userId) {
      p.onRequireAuth();
      return;
    }
    const code = draft,
      stdin = savedInput;
    setDiagnosticReplay(undefined);
    setReplayFocus(undefined);
    setMode("code");
    setMobilePane("code");
    setPane("code");
    setRunning(true);
    setRunError("");
    setConsoleTab("output");
    const controller = new AbortController();
    runController.current = controller;
    try {
      const res = await fetch("/api/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, lessonId: lesson.id, code, stdin }),
        signal: controller.signal,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      if (controller.signal.aborted) return;
      setResult(data);
      setRunCode(code);
      setRunInput(stdin);
      if (showAnimation && data.trace?.status === "available") {
        setMode("replay");
        setMobilePane("observe");
        setPane("visual");
      }
      p.onRun(data);
      void flow
        .afterRun(data, code, stdin)
        .catch((e) => flow.setError(e.message));
      if (data.passed) {
        notify("样例通过。接着完成本次理解检验。");
      }
      // 运行后先保留标准输出；样例结果在相邻页签查看，手机主动带到结果区。
      if (!showAnimation && window.innerWidth <= 1000)
        requestAnimationFrame(()=>consoleRef.current?.scrollIntoView({block:"nearest",behavior:"smooth"}));
    } catch (e) {
      if (!controller.signal.aborted) setRunError((e as Error).message);
    } finally {
      if (runController.current === controller) runController.current = null;
      if (live.current) setRunning(false);
    }
  }
  async function ask(text: string, skill = "hint") {
    if (thinking || !historyReady || !text.trim()) return;
    if (!userId) {
      p.onRequireAuth();
      return;
    }
    const controller = new AbortController();
    coachController.current = controller;
    setThinking(true);
    setQuestion("");
    setMessages((v) => [...v, { role: "user", content: text }]);
    try {
      const res = await fetch("/api/coach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId,
          lessonId: lesson.id,
          code: draft,
          stdin: savedInput,
          question: text,
          skill,
          level,
          attemptId: !stale ? result?.id : undefined,
          visual: {
            version: plan.version,
            options,
            stepIndex: position,
            sceneId: scene.id,
          },
        }),
        signal: controller.signal,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      if (controller.signal.aborted) return;
      setMessages((v) => [...v, { role: "assistant", ...data }]);
      p.onStudyChange();
    } catch (e) {
      if (!controller.signal.aborted)
        setMessages((v) => [
          ...v,
          {
            role: "assistant",
            content: (e as Error).message,
            provider: "error",
          },
        ]);
    } finally {
      if (coachController.current === controller && live.current)
        setThinking(false);
    }
  }
  const panelMotion=useBriefMotion(`${mode}:${mobilePane}`,220);
  const consoleMotion=useBriefMotion(`${result?.id??''}:${consoleTab}`,240);
  return (
    <main className="learning-workspace modern-workspace classroom-workspace" data-mode={mode} data-mobile-pane={mobilePane} data-panel-motion={panelMotion} data-console-motion={consoleMotion} data-running={running} onKeyDownCapture={(event) => {
      // 在编辑器默认键位之前消费快捷键，并按当前模式分派，防止插空行或运行错代码。
      if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
        // 对话表单和概念探究弹窗有自己的提交语义，不能触发隐藏的主程序运行。
        if ((event.target as HTMLElement).closest('.teacher-composer, .study-coach, dialog, [role="dialog"]')) return;
        event.preventDefault();
        event.stopPropagation();
        if (mode === "experiment") experimentRun.current?.run();
        else void run();
      }
    }}>
      <div className="learning-toolbar">
        <button
          className="workspace-back"
          aria-label="返回课程目录"
          onClick={p.onBack}
        >
          <ArrowLeft size={16} />
          <span>课程目录</span>
        </button>
        <div className="learning-lesson-menu">
          <button onClick={() => setMenu((v) => !v)}>
            {lesson.title}
            <ChevronDown size={15} />
          </button>
          {menu && (
            <div className="lesson-menu">
              {languageLessons.map((l, i) => (
                <button key={l.id} onClick={() => p.onOpen(l.id)}>
                  <span>{i + 1}</span>
                  {l.title}
                  {p.completed.includes(l.id) && <Check size={13} />}
                </button>
              ))}
            </div>
          )}
        </div>
        <span className="learning-position">
          {positionInCourse + 1} / {languageLessons.length}
        </span>
        <div className="learning-toolbar-end">
          <button className="workspace-tool" onClick={p.onHome}>
            我的学习
          </button>
          <button
            className="workspace-tool"
            aria-expanded={resourcesOpen}
            onClick={() => setResourcesOpen(!resourcesOpen)}
          >
            课程资料
          </button>
          {messages.length > 0 && (
            <button
              className="workspace-tool"
              aria-expanded={chatOpen}
              onClick={() => {
                setChatOpen(!chatOpen);
                setCoachTab("chat");
              }}
            >
              历史提问
            </button>
          )}
          {p.saveStatus === "error" || p.saveStatus === "guest" ? (
            <button
              className={`study-save ${p.saveStatus}`}
              onClick={p.onSaveRetry}
            >
              {p.saveStatus === "error" ? "保存失败 · 重试" : "登录后保存"}
            </button>
          ) : (
            <span className="study-save" data-state={p.saveStatus} role="status">
              {p.saveStatus==='saved'?<Check size={14} aria-hidden="true"/>:<LoaderCircle size={14} className="spin" aria-hidden="true"/>}
              <span>{mode === "experiment" ? "主代码" : ""}{p.saveStatus === "saved" ? "已保存" : "保存中…"}</span>
            </span>
          )}
          <SelectControl
            label="切换编程语言" compact
            value={lesson.language}
            onValueChange={(value) => {
              const language = value as Language;
              const equivalent = equivalentLesson(lesson, language);
              if (!equivalent)
                notify("目标语言暂无对应知识点，已打开该语言的第一课。");
              p.onOpen(equivalent?.id ?? `${language}-1`);
            }}
            options={languages.map(l=>({value:l.id,label:l.name,icon:<LanguageMark language={l.id} small/>}))}
          />
        </div>
      </div>
      <header className="mission-workspace-header">
        <div>
          <small>
            {p.missions.loading
              ? "正在恢复学习任务"
              : activeMission?.source === "deepseek"
                ? "AI安排的学习任务"
                : activeMission
                  ? "自主选择的学习任务"
                  : "课程预览"}
          </small>
          <h1>{lesson.title}</h1>
          <div className="lesson-learning-goal"><span>本节目标</span><p>{lessonIntroduction(lesson).goal}</p></div>
          {lesson.practiceLevel&&<p className="practice-level-note">{lesson.practiceLevel==="independent"?"独立实践：自己组织完整程序，再用多组输入验证。":lesson.practiceLevel==="partial"?"补全练习：自己补出关键步骤，逐步减少对模板的依赖。":"引导练习：先读懂示例，再完成一次有依据的修改。"}</p>}
        </div>
        <div className="workspace-purpose-actions">
          {!activeMission&&!p.remediation.session && <button className="button primary" disabled={adopting || p.missions.busy} onClick={async()=>{
            setAdopting(true); setAdoptError("");
            try { await p.onFlush(); if(await p.missions.adopt(lesson.id)) await flow.enter(); }
            catch(e) { setAdoptError((e as Error).message); }
            finally { setAdopting(false); }
          }}>{adopting ? "正在准备…" : "学习这节课"}<ArrowRight size={15}/></button>}
        </div>
      </header>
      <RemediationBanner review={p.remediation} currentLessonId={lesson.id} onResume={p.onReviewResume} onReturn={p.onReviewReturn} onCheck={()=>{setMode('visual');setPane('visual');setMobilePane('observe');setReviewRequest(v=>v+1);}}/>
      {p.returnedArrayReview && <AfterArrayReview key={p.returnedArrayReview}/>}
      {adoptError && <p role="alert" className="task-warning">{adoptError}</p>}
      <nav className="task-mobile-navigation ui-marker-group" aria-label="任务工作区域">
        <SelectionMarker selection={mobilePane} selector={'button[aria-pressed="true"]'}/>
        <button
          aria-pressed={mobilePane === "teach"}
          onClick={() => setMobilePane("teach")}
        >
          教学{flow.busy ? " · 讲解中" : ""}
        </button>
        <button
          aria-pressed={mobilePane === "code"}
          onClick={() => { setMobilePane("code"); setMode("code"); setPane("code"); }}
        >
          代码
        </button>
        <button aria-pressed={mobilePane === "observe"} onClick={() => { setMobilePane("observe"); if (mode === "code" || mode === "experiment") setMode(mode === "code" && !stale && result?.trace?.steps?.length ? "replay" : "visual"); setPane("visual"); }}>观察</button>
      </nav>
      <div className={`learning-grid work-mode-${mode}`}>
        <TeachingConversation
          onRead={index=>{
            setResourcesOpen(true);
            requestAnimationFrame(()=>{
              const section = reading.current?.querySelectorAll("details")[index];
              if (section) section.open = true;
              const target = section?.querySelector("summary") ?? reading.current?.parentElement?.querySelector<HTMLElement>(".learning-goals");
              target?.scrollIntoView({block:"center",behavior:"instant"});
              target?.focus({preventScroll:true});
            });
          }}
          compact
          questionRequest={questionRequest}
          lesson={lesson}
          running={running}
          onCompose={() => setVisualFocus((v) => v + 1)}
          viewContext={
            mode === "experiment"
              ? experimentView
              : mode === "visual"
                ? {
                    kind: "lesson",
                    sceneId: scene.id,
                    options,
                    stepIndex: position,
                  }
                : !stale && !extraReplay && result?.trace?.steps?.length
                  ? {
                      kind: "execution",
                      attemptId: result.id,
                      stepIndex:
                        mode === "replay" ? replayIndex : observedIndex,
                    }
                  : undefined
          }
          flow={flow}
          remediationKey={p.remediation.suggestion?`${p.remediation.suggestion.id}:${p.remediation.suggestion.count}`:undefined}
          remediation={<RemediationSuggestion review={p.remediation} disabled={flow.busy||running} onStart={p.onRemediate} onDismiss={()=>{const id=p.missions.active?.id,concept=p.remediation.suggestion?.id;if(id&&concept)void p.remediation.dismiss(id,concept);}}/>}
          missions={p.missions}
          userId={userId}
          onRun={() => void run()}
          onFocus={focusEvidence}
          onDiagnosticReplay={isWhile ? openDiagnosticReplay : undefined}
          onHome={p.onHome}
          onRequireAuth={p.onRequireAuth}
          onFlush={p.onFlush}
          courseReview={
            <>
              <details className="course-review-example" open>
                <summary>本题使用的课程示例</summary>
                <small>课程模型，与当前编辑器程序分别记录。</small>
                <SourceBlock language={lesson.language} code={scene.code} />
              </details>
              <UnderstandingQuestion
                key={activeMission?.id ?? "course"}
                question={plan.questions[1]}
                record={
                  activeMission && p.missions.progress?.reviewFallback
                    ? { review: p.missions.progress.courseReview }
                    : study
                }
                onSubmit={submitQuestion}
              />
            </>
          }
        />
        <aside
          className={`study-lesson resource-drawer ${resourcesOpen ? "drawer-open" : ""}`}
        >
          <button
            className="drawer-close"
            onClick={() => setResourcesOpen(false)}
          >
            关闭课程资料 <X size={16} />
          </button>
          <div className="study-eyebrow">
            {plan.chapter} / 第{positionInCourse + 1}节
          </div>
          <h1>{lesson.title}</h1>
          <p className="study-subtitle">{lesson.subtitle}</p>
          <div className="study-state-label">
            {studyStatus(study)}
            {p.completed.includes(lesson.id) && " · 练习通过"}
          </div>
          <section className="learning-goals">
            <h2>为什么学这一节</h2>
            <p>{lessonIntroduction(lesson).why}</p>
            <h2>本节目标</h2>
            <ul>
              {plan.goals.map((g) => (
                <li key={g}>{g}</li>
              ))}
            </ul>
            <small>建议基础：{plan.prerequisites.join("、")}</small>
          </section>
          <div className="reading-sections" ref={reading}>
            {plan.sections.map((s, i) => (
              <details key={s.title} open={i === 0 || undefined}>
                <summary>{s.title}</summary>
                <p>{s.text}</p>
              </details>
            ))}
          </div>
          <div className="study-task">
            <span>
              <Code2 size={15} />
              本节编码任务
            </span>
            <p>{lesson.task}</p>
            <small>预期输出</small>
            <pre>{lesson.expected}</pre>
            <button
              onClick={() => {
                setMode("code");
                setMobilePane("code");
                setPane("code");
                setResourcesOpen(false);
                document
                  .getElementById("task-workbench")
                  ?.scrollIntoView({ block: "start" });
              }}
            >
              打开我的代码
              <ArrowRight size={14} />
            </button>
          </div>
          <p className="course-question-guide">先读懂基础，再动手验证。预测与追问由AI老师结合你的学习过程提出。</p>
          <button
            className="study-solution-button"
            onClick={() => setSolution((v) => !v)}
          >
            {solution ? "收起参考解析" : "查看参考解析"}
            <ChevronDown size={14} />
          </button>
          {solution && (
            <div className="study-solution">
              <p>{lesson.hints[2]}</p>
              <SourceBlock language={lesson.language} code={lesson.solution} />
              <p>{plan.takeaway}</p>
              <button
                onClick={() => {
                  p.onDraft(lesson.solution);
                  setMode("code");
                  setMobilePane("code");
                  setPane("code");
                  setResourcesOpen(false);
                  notify("已放入参考代码，请运行并尝试理解检查。");
                }}
              >
                <Copy size={13} />
                放入编辑器
              </button>
            </div>
          )}
          <div className="study-lesson-navigation">
            <button
              disabled={positionInCourse === 0}
              onClick={() => p.onOpen(languageLessons[positionInCourse - 1].id)}
            >
              <ChevronLeft size={15} />
              上一节
            </button>
            <button
              disabled={positionInCourse === languageLessons.length - 1}
              onClick={() => p.onOpen(languageLessons[positionInCourse + 1].id)}
            >
              下一节
              <ChevronRight size={15} />
            </button>
          </div>
        </aside>
        <section
          id="task-workbench"
          className={`study-center ${pane === "visual" || pane === "code" ? "mobile-active" : ""}`}
        >
          <div className="study-mode-tabs ui-marker-group ui-marker-line">
            <SelectionMarker selection={mode} selector="button.selected" variant="line"/>
            <button
              className={"mode-visual " + (mode === "visual" ? "selected" : "")}
              aria-pressed={mode==='visual'}
              onClick={() => {
                setMode("visual");
                setPane("visual");
              }}
            >
              <Play size={15} />
              课程演示
            </button>
            <button
              className={"mode-code " + (mode === "code" ? "selected" : "")}
              aria-pressed={mode==='code'}
              onClick={() => {
                openPractice();
              }}
            >
              <Code2 size={15} />
              我的代码
            </button>
            <button
              className={"mode-replay " + (mode === "replay" ? "selected" : "")}
              aria-pressed={mode==='replay'}
              onClick={() => {
                setDiagnosticReplay(undefined);
                setMode("replay");
                setPane("visual");
              }}
            >
              <span className="mode-desktop-label">{replayNote?"回放说明":"真实回放"}</span><span className="mode-mobile-label">{replayNote?"回放说明":"真实回放"}</span>
            </button>
            <button
              className={"mode-experiment " + (mode === "experiment" ? "selected" : "")}
              aria-pressed={mode==='experiment'}
              onClick={() => {
                setMode("experiment");
                setPane("visual");
              }}
            >
              错误实验
            </button>
            <span>
              {mode === "visual"
                ? "课程模型"
                : mode === "replay"
                  ? "实测轨迹"
                  : mode === "experiment"
                    ? "单独保存，不计课程成绩"
                    : "真实编译运行"}
            </span>
          </div>
          <LessonGuide lesson={lesson} mode={mode} hasReplay={result?.trace?.status==="available"&&result.trace.steps.length>0} replayNote={replayNote} onPractice={openPractice} onObserve={()=>{setMode("visual");setPane("visual");setMobilePane("observe");}}/>
          {result?.passed&&!stale&&p.remediation.session?.targetLessonId!==lesson.id&&(mode==='code'||mode==='replay')&&<RunReceipt lesson={lesson} result={result} onOpen={source=>p.onArchive(result,source)}/>}
          <div className="study-center-body" hidden={mode !== "visual"}>
            <LessonVisualization
              lesson={lesson}
              scene={scene}
              options={options}
              onOptions={changeOptions}
              position={position}
              onPosition={setPosition}
              playbackContext={`${pane}:${mode}:${visualFocus}:${thinking}:${flow.busy}`}
              onAsk={(text, stepIndex) => {
                const details = lesson.language === "java" ? undefined : lesson.index === 0 ? `文字：${options.text.slice(0,12)}${options.text.length>12?"…":""}` : lesson.index < 6 ? `${lesson.index >= 2 ? options.fixed ? "修正示例 · " : "初始示例 · " : ""}参数${options.value}` : undefined;
                setQuestionRequest(captureQuestion({ text, nonce: Date.now(), label: `${lesson.title} · 第${stepIndex + 1}步`, details, reference: { kind: "lesson", sceneId: scene.id, options, stepIndex } }));
                setMobilePane("teach"); setVisualFocus(v => v + 1);
              }}
            >
            <details
              className="optional-course-check"
              open={extraPracticeOpen}
              onToggle={(e) => setExtraPracticeOpen(e.currentTarget.open)}
            >
              <summary>{p.remediation.session?.targetLessonId===lesson.id?'补学理解检查':'课程自测（可选）'}</summary>
              <div ref={reviewTarget} className="study-understanding">
                <UnderstandingQuestion
                  question={plan.questions[1]}
                  record={study}
                  onSubmit={submitQuestion}
                />
              </div>
            </details>
            <div className="study-next-action">
              <BookOpen size={19} />
              <p>
                理解示例后，回到自己的代码修正问题。演示、样例通过和理解检查分别记录。
              </p>
              <button
                onClick={() => {
                  openPractice();
                }}
              >
                编写与验证
                <ArrowRight size={15} />
              </button>
            </div>
            </LessonVisualization>
          </div>
          {mode === "replay" && (
            <>
            {(isWhile || extraReplay) && <button className="while-back" type="button" onClick={backToCode}>返回代码</button>}
            {extraReplay && <button className="while-back" type="button" onClick={() => setDiagnosticReplay(undefined)}>查看我的运行</button>}
            <ExecutionReplay
              language={lesson.language}
              key={extraReplay ? `check:${extraReplay.item.id}` : `main:${result?.id}`}
              result={extraReplay ? { id:`${result?.id}:${extraReplay.item.id}`, trace: extraReplay.item.trace } : result}
              code={runCode}
              stale={stale}
              focus={extraReplay ? (extraReplay.stopStep ? { step: extraReplay.stopStep, nonce: 0 } : undefined) : mainFocus}
              context={`${pane}:${mode}:${flow.busy}:${visualFocus}`}
              onViewedStep={extraReplay ? undefined : setReplayIndex}
              diagnosticInput={extraReplay?.item.input}
              showWhileComparison={isWhile}
            />
            </>
          )}
          {(mode === "experiment" || experimentOpened) && (
            <div hidden={mode !== "experiment"}>
            <ErrorLab
              active={mode === "experiment"}
              runRef={experimentRun}
              lesson={lesson}
              userId={userId}
              context={`${mode}:${visualFocus}`}
              onContext={setExperimentView}
              onAnalyze={(v) => {
                void flow.observeExperiment(v);
              }}
            />
            </div>
          )}
          <div className="study-code-body" hidden={mode !== "code"} style={{"--console-height":`${consoleHeight}px`} as CSSProperties}>
            {replayNote&&<div className="replay-capability-note"><span>{replayNote}</span><button onClick={()=>{setMode("visual");setMobilePane("observe");}}>看课程演示</button></div>}
            <div className="study-editor-caption">
              <code>
                {sourceFileName(lesson.language)} · {languageVersions[lesson.language]}
              </code>
              <button aria-label="重置代码" onClick={() => setReset(true)}>
                <RotateCcw size={15} />
              </button>
            </div>
            <div className="task-code-observe">
              <div className="study-code-editor">
                  {(codeOpened || mode === "code") && <CodeEditor
                    value={draft}
                    onChange={p.onDraft}
                    language={lesson.language}
                    highlightLine={
                      activeAIFocus?.line ?? (!stale ? observedLine : undefined)
                    }
                  />}
              </div>
              <LiveEvidence
                result={result}
                stale={stale}
                focus={mainFocus}
                onStep={setObservedLine}
                onViewedStep={setObservedIndex}
              />
            </div>
            {activeAIFocus && (
              <div className="code-ai-annotation">
                <span>
                  {flow.task?.decision?.action === "retest"
                    ? "迁移检验"
                    : `AI定位 · 第${activeAIFocus.line}行`}
                </span>
                <p>
                  {flow.task?.decision?.action === "retest"
                    ? "本次代码已通过，请在当前教学任务中查看新题并独立作答。"
                    : `第${activeAIFocus.step}步的变量与输出已定位到执行观察。`}
                </p>
                <button
                  onClick={() => {
                    if (flow.task?.decision?.action === "retest") {
                      setMobilePane("teach");
                      requestAnimationFrame(() => document
                        .getElementById("current-migration-check")
                        ?.scrollIntoView({
                          block: "center",
                          behavior: window.matchMedia(
                            "(prefers-reduced-motion: reduce)",
                          ).matches
                            ? "auto"
                            : "smooth",
                        }));
                      return;
                    }
                    setMode("replay");
                    setPane("visual");
                  }}
                >
                  {flow.task?.decision?.action === "retest"
                    ? "查看检验"
                    : "对照真实状态"}
                  <ArrowRight size={13} />
                </button>
              </div>
            )}
            <div className="study-run-bar">
              <span>
                {!status.checked
                  ? "正在检查运行环境"
                  : status.runner
                    ? "运行环境已就绪"
                    : "运行服务未就绪"}{" "}
                · Ctrl + Enter
              </span>
              {!replayNote&&<button
                className="code-animation-run"
                disabled={running || flow.replyPending || flow.retestBusy}
                onClick={() => void run(true)}
              >
                运行并回放
              </button>}
              <button
                disabled={running || flow.replyPending || flow.retestBusy}
                onClick={() => void run()}
              >
                {running ? (
                  <LoaderCircle size={16} className="spin" />
                ) : (
                  <Play size={16} />
                )}
                {running
                  ? "运行中…"
                  : flow.replyPending || flow.retestBusy
                    ? "正在保存本次作答…"
                    : "运行代码"}
              </button>
            </div>
            {stale && (
              <p className="result-stale">
                代码或输入已修改，下方结果来自旧版本。请重新运行。
              </p>
            )}
            {runError && (
              <p className="study-error" role="alert">
                {runError}
              </p>
            )}
            {isWhile && result && !stale && !running && <WhilePractice result={result} code={runCode} input={runInput}
              onReplay={(step,line,source)=>focusEvidence({source:"execution",step,line,variable:"i"},source)}
              onSamples={()=>{
                setConsoleTab("tests");
                requestAnimationFrame(()=>consoleRef.current?.scrollIntoView({block:"nearest"}));
              }}
              mayRetest={flow.task?.attemptId === result.id && flow.task.retestAvailable !== false && !flow.task.retestResult?.correct}
              alreadyRetesting={Boolean(flow.task?.retest)}
              retestBusy={flow.busy || flow.retestBusy}
              onRetest={async()=>{
                try {
                  if (!flow.task?.retest && !await flow.startRetest()) return;
                  setMobilePane("teach");
                  requestAnimationFrame(()=>{
                    const question=document.getElementById("current-migration-check");
                    question?.scrollIntoView({block:"nearest"});
                    question?.focus({preventScroll:true});
                  });
                } catch(e) { flow.setError((e as Error).message);setMobilePane("teach"); }
              }}/>
            }
            <ConsoleResizeHandle target={consoleRef} height={consoleHeight} onHeight={setConsoleHeight}/>
            <div className="study-console" ref={consoleRef}>
              <div className="study-console-tabs ui-marker-group ui-marker-line">
                <SelectionMarker selection={consoleTab} selector="button.selected" variant="line"/>
                {(
                  [
                    { id: "output", title: "运行结果" },
                    { id: "tests", title: "样例检查" },
                    { id: "input", title: "标准输入" },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    aria-label={t.title}
                    className={consoleTab === t.id ? "selected" : ""}
                    onClick={() => setConsoleTab(t.id)}
                  >
                    {t.title}
                    {t.id==="tests"&&result&&<span className="console-test-count">{result.tests.filter(test=>test.passed).length}/{result.tests.length}</span>}
                  </button>
                ))}
                {result?.trace?.status==="available" && result.trace.steps.length>0 && !stale && (
                  <button
                    onClick={() => {
                      setMode("replay");
                      setPane("visual");
                    }}
                  >
                    查看执行回放
                  </button>
                )}
              </div>
              {consoleTab === "input" ? (
                <label className="study-stdin">
                  <span>运行前一次性填写，程序按需读取。</span>
                  <textarea
                    aria-label="标准输入"
                    maxLength={4000}
                    value={savedInput}
                    onChange={(e) => p.onInput(e.target.value)}
                  />
                </label>
              ) : !result ? (
                <div className="study-no-result">
                  <Code2 size={25} />
                  <p>运行你的代码，在这里查看真实结果。</p>
                </div>
              ) : consoleTab === "tests" ? (
                <div className="study-test-list">
                  <h3>
                    {result.passed ? "全部样例通过" : "还有样例未通过"}
                    <small>
                      {result.tests.filter((t) => t.passed).length} /{" "}
                      {result.tests.length}
                    </small>
                  </h3>
                  {lesson.topic === "function" && (
                    <p>
                      检查会实际调用square，使用多组参数，而不只检查屏幕上是否出现25。
                    </p>
                  )}
                  {result.tests.map((test, i) => (
                    <details key={i} open={!test.passed}>
                      <summary>
                        <span className={test.passed ? "correct" : "retry"}>
                          {test.passed ? "通过" : "未通过"}
                        </span>
                        样例{i + 1}
                        {test.input &&
                          ` · ${lesson.topic === "function" ? "参数" : "输入"} ${test.input}`}
                      </summary>
                      <div>
                        <small>预期</small>
                        <pre>{test.expected}</pre>
                        <small>实际</small>
                        <pre>{test.actual || "（无输出）"}</pre>
                      </div>
                    </details>
                  ))}
                </div>
              ) : (
                <div className="study-real-output">
                  <span>
                    {runStatusLabel[result.status] || "执行未完成"} ·{" "}
                    {result.durationMs} ms · 退出码 {result.exitCode}
                  </span>
                  <pre>{result.stdout || "（无标准输出）"}</pre>
                  {executionInterruption(result) && <p role="status">{executionInterruption(result)}</p>}
                  {(result.compileOutput || result.stderr) && (
                    <pre className="study-error">
                      {result.compileOutput || result.stderr}
                    </pre>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>
        <aside
          className={`study-coach chat-drawer ${chatOpen ? "drawer-open" : ""}`}
        >
          <button className="drawer-close" onClick={() => setChatOpen(false)}>
            关闭历史提问 <X size={16} />
          </button>
          <div className="study-coach-title">
            <MessageCircle size={19} />
            <h2>历史提问</h2>
            <span className={flow.configured ? "online" : ""}>
              {!status.checked
                ? "检查连接…"
                : flow.configured
                  ? "DeepSeek"
                  : "待连接"}
            </span>
          </div>
          <div className="study-coach-context" hidden={coachTab !== "chat"}>
            <b>结合当前课、代码与学习记录</b>
            <p>解释课程示例，或结合运行结果分析。</p>
            <label>
              提示深度
              <SelectControl label="提示深度" value={String(level)} full onValueChange={value=>setLevel(Number(value))} options={[{value:'1',label:'方向提示'},{value:'2',label:'关键位置'},{value:'3',label:'局部表达式'}]}/>
            </label>
          </div>
          <div className="study-messages" hidden={coachTab !== "chat"}>
            {historyError && (
              <div className="study-error">
                {historyError}
                <button onClick={() => setReloadChats((v) => v + 1)}>
                  重新加载对话
                </button>
              </div>
            )}
            {!historyReady && !historyError && (
              <p className="muted-copy">正在读取对话…</p>
            )}
            {historyReady && !messages.length && (
              <div className="study-coach-empty">
                <Lightbulb size={26} />
                <h3>从一个具体问题开始</h3>
                <p>
                  “{lesson.concepts[0]}在这个例子里起什么作用？”
                  <br />
                  “我该用哪些输入验证这次修改？”
                </p>
              </div>
            )}
            {messages.map((m, i) => (
              <div
                className={`study-message ${m.role} ${m.provider === "error" ? "error" : ""}`}
                key={i}
              >
                <span>
                  {m.role === "user"
                    ? "我的问题"
                    : m.provider === "deepseek"
                      ? "DeepSeek"
                      : m.provider === "error"
                        ? "请求未完成"
                        : "课程提示"}
                </span>
                <div>
                  <TeachingText language={lesson.language} text={m.content} />
                </div>
                {m.context?.revision && m.context.revision !== revision && (
                  <small className="old-message">基于旧版本代码或输入</small>
                )}
                {m.tools?.length ? <small>{m.tools.join(" · ")}</small> : null}
                {(
                  m.context?.focuses ??
                  (m.context?.focus ? [m.context.focus] : [])
                ).map((f) => (
                  <button
                    key={`${f.sceneId}:${f.stepId}`}
                    className="focus-step"
                    disabled={m.context?.revision !== revision}
                    onClick={() => {
                      const target = buildScene(lesson, f.options);
                      const index = target.steps.findIndex(
                        (s) => s.id === f.stepId,
                      );
                      if (target.id !== f.sceneId || index < 0) {
                        notify("示例已更新，无法恢复这条定位。请重新提问。");
                        return;
                      }
                      setOptions(f.options);
                      setPosition(index);
                      setVisualFocus((value) => value + 1);
                      setMode("visual");
                      setPane("visual");
                    }}
                  >
                    {f.label}
                    <ArrowRight size={13} />
                  </button>
                ))}
              </div>
            ))}
            {thinking && (
              <div className="study-thinking">
                <LoaderCircle size={15} className="spin" />
                正在查阅与整理…
              </div>
            )}
            <div ref={chatEnd} />
          </div>
          <div className="study-coach-compose" hidden={coachTab !== "chat"}>
            <div className="study-quick-prompts">
              <button
                disabled={thinking || !historyReady}
                onClick={() => ask("请解释当前课程示例的这一步。", "explain")}
              >
                解释这一步
              </button>
              <button
                disabled={thinking || !historyReady}
                onClick={() => ask("请按我选择的深度给一个提示。", "hint")}
              >
                给我提示
              </button>
              <button
                disabled={thinking || !historyReady}
                onClick={() =>
                  ask(
                    "请结合当前代码和输入的真实运行结果分析问题。",
                    "diagnose",
                  )
                }
              >
                分析结果
              </button>
              <button
                onClick={() => {
                  setMode("visual");
                  setPane("visual");
                  setReviewRequest((value) => value + 1);
                  setChatOpen(false);
                }}
              >
                理解检查
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void ask(question);
              }}
            >
              <textarea
                aria-label="向编程助教提问"
                placeholder="输入具体问题…"
                maxLength={2000}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing
                  ) {
                    e.preventDefault();
                    void ask(question);
                  }
                }}
              />
              <div>
                <small>Enter发送 · Shift Enter换行</small>
                {thinking ? (
                  <button
                    type="button"
                    aria-label="停止回答"
                    onClick={() => {
                      coachController.current?.abort();
                      setThinking(false);
                    }}
                  >
                    <X size={16} />
                  </button>
                ) : (
                  <button
                    aria-label="发送问题"
                    disabled={!question.trim() || !historyReady}
                  >
                    <Send size={16} />
                  </button>
                )}
              </div>
            </form>
            <small>模型解释需要验证；课程示例与运行事实分别标注。</small>
          </div>
        </aside>
      </div>
      {reset && (
        <div className="modal-overlay" onClick={() => setReset(false)}>
          <section
            className="confirm-modal"
            role="dialog"
            aria-modal="true"
            aria-label="重置代码"
            onClick={(e) => e.stopPropagation()}
          >
            <h3>恢复本课初始代码？</h3>
            <p>当前草稿将被替换，已完成的学习记录会保留。</p>
            <div>
              <button
                className="button secondary"
                onClick={() => setReset(false)}
              >
                继续编辑
              </button>
              <button
                className="button primary"
                onClick={() => {
                  p.onDraft(lesson.starter);
                  setReset(false);
                }}
              >
                重置代码
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
