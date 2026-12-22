import { Fragment } from "react";
import type { Language } from "../../shared/curriculum";
import { useSourceLines } from "../hooks/useSourceLines";

// 复用只读代码的高亮。保留原始换行和缩进，便于学生从讲解或历史记录复制。
export default function SourceBlock({code, language, className = ""}: {
  code: string;
  language?: Language;
  className?: string;
}) {
  const lines = useSourceLines(code, language);
  return (
    <pre className={`source-block ${className}`.trim()}>
      <code>{lines.map((line, i) => (
        <Fragment key={i}>{i > 0 && "\n"}{line}</Fragment>
      ))}</code>
    </pre>
  );
}
