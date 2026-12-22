import { tagHighlighter, tags as t } from "@lezer/highlight";

// 编辑器和只读代码共用命名样式，动画无需挂载第二个编辑器。
export const codeSyntax = tagHighlighter([
  { tag: [t.keyword, t.modifier, t.bool, t.null, t.operatorKeyword], class: "cc-syntax-keyword" },
  { tag: t.controlKeyword, class: "cc-syntax-control" },
  { tag: [t.typeName, t.className, t.namespace], class: "cc-syntax-type" },
  { tag: [t.variableName, t.propertyName], class: "cc-syntax-name" },
  { tag: [t.function(t.variableName), t.function(t.propertyName)], class: "cc-syntax-function" },
  { tag: [t.string, t.character, t.regexp], class: "cc-syntax-string" },
  { tag: t.number, class: "cc-syntax-number" },
  { tag: t.comment, class: "cc-syntax-comment" },
  { tag: [t.meta, t.processingInstruction], class: "cc-syntax-meta" },
  { tag: t.invalid, class: "cc-syntax-invalid" },
]);
