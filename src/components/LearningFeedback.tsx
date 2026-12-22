import { CheckCircle2, Compass, ScanSearch } from "lucide-react";
import { findLesson, type Lesson } from "../../shared/curriculum";
import type { LearningState } from "../../shared/account";
import type { MissionProgress } from "../../shared/mission";

export default function LearningFeedback({learning, lesson, progress}:{
  learning:LearningState; lesson?:Lesson|null; progress?:MissionProgress|null;
}) {
  const recent=[...learning.attempts].reverse();
  const target=lesson ?? findLesson(recent[0]?.lessonId ?? "");
  if (!target) return null;
  const task=progress?.episode?.lessonId===target.id ? progress.episode : null;
  const runs=recent.filter(a=>a.lessonId===target.id);
  const run=runs[0];
  const review=learning.study[target.id]?.review;
  const passed=learning.completed.includes(target.id);
  const concepts=target.concepts.slice(0,2).join("、") || target.title;
  // 样例通过和独立理解分开陈述；修改后的草稿不继续引用旧版本的诊断。
  const current=task && !progress?.stale && (!run || task.attemptId===run.id);
  const independent=current && progress?.verification==="independent";
  const issue=current && !run?.passed ? task.decision?.learningIssue?.reason : undefined;
  const lastPassed=recent.find(a=>a.passed);
  const strength=independent ? concepts+" · 独立迁移题通过"
    : passed && review?.correct ? target.title+" · 练习和课程理解题均已通过"
    : passed ? target.title+" · 已通过练习样例"
    : lastPassed ? (findLesson(lastPassed.lessonId)?.title ?? "之前的课程")+" · 练习通过"
    : review?.correct ? target.title+" · 课程理解题已答对"
    : run ? "已完成真实运行，尚未通过本课全部样例。" : "本课还没有运行记录。";
  const needsReview=current && (task.retestResult?.correct===false || progress?.courseReview?.correct===false);
  const focus=progress?.stale ? "当前草稿有改动，上次结果只适用于旧代码。"
    : issue || (needsReview ? "理解检查仍需订正，回看"+concepts+"。"
    : run && !run.passed ? concepts+" · 最近一次运行未通过。"
    : independent ? "换一组边界输入，检查结论是否仍成立。"
    : run?.passed ? "样例已通过，再确认能否独立解释"+concepts+"。" : "先观察"+concepts+"。");
  const next=progress?.stale ? "运行最新代码，核对输出。"
    : progress?.canAdvance ? "回顾本题思路，继续下一项任务。"
    : needsReview ? "回到课堂，解释自己的选择后再订正。"
    : run && !run.passed ? "打开运行结果，查看首个未通过的样例或错误信息。"
    : run?.passed ? "回到课堂完成理解检查。"
    : target.practiceLevel === "independent" ? "先独立编写代码，再用边界输入验证。"
    : "在课程演示中单步观察，再运行代码。";
  return <section className="learning-feedback" aria-label="个人学习反馈">
    <h2>学习反馈</h2>
    <p><CheckCircle2 size={16}/><b>{independent?"已独立验证":"学习进展"}</b>{strength}</p>
    <p><ScanSearch size={16}/><b>{issue?"AI 诊断":run?"复习重点":"本课重点"}</b>{focus}</p>
    <p><Compass size={16}/><b>建议下一步</b>{next}</p>
  </section>;
}
