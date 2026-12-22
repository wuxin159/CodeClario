import { useEffect, useState } from "react";
import { Copy } from "lucide-react";
import { languageName, type Language } from "../../shared/curriculum";
import SourceBlock from "./SourceBlock";

const fenceLanguages = new Map<string, Language>([
  ["c", "c"], ["cpp", "cpp"], ["c++", "cpp"],
  ["py", "python"], ["python", "python"], ["java", "java"],
]);

function TeachingCode({block, language}: {block: string; language?: Language}) {
  const body = block.slice(3, -3);
  const newline = body.indexOf("\n");
  const tag = newline < 0 ? "" : body.slice(0, newline).trim().toLowerCase();
  // 明确标成输出或其他语言的内容按纯文本展示，不误用当前课程的语法。
  const syntax = tag ? fenceLanguages.get(tag) : language;
  const code = body.slice(newline + 1);
  const [status, setStatus] = useState("");
  useEffect(() => {
    if (!status) return;
    const timer = window.setTimeout(() => setStatus(""), 2400);
    return () => window.clearTimeout(timer);
  }, [status]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setStatus("已复制");
    } catch {
      setStatus("请手动选择复制");
    }
  }
  return <div className="teaching-snippet">
    <div className="snippet-tools">
      <b>{syntax ? languageName(syntax) : tag === "output" ? "输出" : "文本"}</b>
      <button type="button" onClick={copy}><Copy size={14}/><span aria-live="polite">{status || "复制"}</span></button>
    </div>
    <SourceBlock className="teaching-code" language={syntax} code={code}/>
  </div>;
}

export default function TeachingText({ text, language }: { text: string; language?: Language }) {
  return (
    <>
      {text.split(/(```[\s\S]*?```)/g).map((block, i) =>
        block.startsWith("```") ? (
          <TeachingCode key={i} block={block} language={language} />
        ) : (
          <span key={i}>
            {block
              .split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
              .map((part, j) =>
                part.startsWith("**") ? (
                  <strong key={j}>{part.slice(2, -2)}</strong>
                ) : part.startsWith("`") ? (
                  <code className="teaching-inline" key={j}>{part.slice(1, -1)}</code>
                ) : (
                  part
                ),
              )}
          </span>
        ),
      )}
    </>
  );
}
