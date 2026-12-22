import { useEffect, useMemo, useState, type ReactNode } from "react";
import { highlightCode } from "@lezer/highlight";
import type { Language } from "../../shared/curriculum";
import { codeSyntax } from "../codeSyntax";

function loadParser(language: Language) {
  if (language === "python") return import("@lezer/python");
  if (language === "java") return import("@lezer/java");
  return import("@lezer/cpp");
}

type Grammar = { language: Language; parser: Awaited<ReturnType<typeof loadParser>>["parser"] };

export function useSourceLines(code: string, language?: Language) {
  const [grammar, setGrammar] = useState<Grammar>();
  useEffect(() => {
    if (!language) return;
    let current = true;
    // 首屏只加载当前语言。切换语言或加载失败时，仍可阅读原始代码。
    loadParser(language).then(({parser}) => {
      if (current) setGrammar({language, parser});
    }).catch(() => {});
    return () => { current = false; };
  }, [language]);

  return useMemo(() => {
    if (!grammar || grammar.language !== language) return code.split("\n");
    // 整段解析以保留跨行注释，按原始换行拆回各行。播放帧变化不重复解析。
    const lines: ReactNode[][] = [[]];
    highlightCode(code, grammar.parser.parse(code), codeSyntax, (text, classes) => {
      const line = lines[lines.length - 1];
      line.push(classes ? <span key={line.length} className={classes}>{text}</span> : text);
    }, () => lines.push([]));
    return lines.map(line => line.length ? line : "");
  }, [code, grammar, language]);
}
