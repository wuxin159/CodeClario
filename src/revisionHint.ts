import type { LearningTask } from "../shared/flow";

// 首次失败仍展示定位问题。学生已经回应且老师建议动手时，将附加问题留作可选提示。
export function revisionHint(task?: LearningTask | null) {
  if (!task?.attemptId || task.practicePassed || !["discussion", "answer"].includes(task.trigger))
    return false;
  const d = task.decision;
  return !!d && !d.hypothesis && /(?:修改|修正|改完|补上|改好|改动|调整|改代码).{0,45}(?:运行|验证|测试)/s.test(d.summary);
}
