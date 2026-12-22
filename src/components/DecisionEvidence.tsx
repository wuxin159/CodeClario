import type { TeachingDecision } from "../../shared/flow";
import { BookOpen } from "lucide-react";

const labels: Record<string,string> = {
  code:"代码", execution:"运行结果", prediction:"预测", answers:"课堂作答", retest:"理解检验",
  history:"学习历史", diagnostic:"额外验证", lesson_view:"课程动画", experiment_view:"错误实验", execution_view:"真实回放",
};

export default function DecisionEvidence({decision,lessonId,onRead}:{
  decision:TeachingDecision;
  lessonId:string;
  onRead?:(section:number)=>void;
}) {
  const sources = decision.sources ?? [];
  const basis = (decision.evidence ?? []).map(key=>labels[key]).filter(Boolean);
  const focus = decision.focus;
  return <>
    {basis.length>0 && <div className="decision-basis">
      <b>{decision.provider==="program" ? "核对依据" : "讲解依据"}</b> {basis.join("、")}
      {focus?.step && <span> · {focus.source==="execution"?"实际执行":"课程示例"}第{focus.step}步{focus.line ? "，第"+focus.line+"行" : ""}</span>}
    </div>}
    {sources.length>0 && <details className="teacher-sources">
      <summary>引用资料 · {sources.length} 条<span>{sources[0].title}</span></summary>
      {sources.map(s=>{
        // 历史资料保留原文，只有本课有效的章节编号才能定位到当前资料抽屉。
        const [id,kind,part]=s.id.split("/");
        const index = kind==="purpose-v1" ? -1 : kind==="intro-v3" && /^\d+$/.test(part) ? Number(part) : null;
        return <div key={s.id} className="reference-item">
          <b>{s.title}</b><p>{s.excerpt}</p>
          {onRead && id===lessonId && index!==null &&
            <button type="button" onClick={()=>onRead(index)}><BookOpen size={14}/>查看本课原文</button>}
        </div>;
      })}
    </details>}
  </>;
}
