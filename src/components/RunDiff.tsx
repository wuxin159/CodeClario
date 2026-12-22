import { useEffect, useMemo, useState } from "react";
import type { AttemptSummary } from "../../shared/account";
import type { Language, RunResult } from "../../shared/curriculum";
import { useSourceLines } from "../hooks/useSourceLines";
import { changedLines } from "../changedLines";

type Snapshot = { lessonId:string; code:string; stdin:string; result:RunResult };

function Changes({before, after, language}: {before:Snapshot; after:Snapshot; language?:Language}) {
  const oldLines = useSourceLines(before.code,language);
  const newLines = useSourceLines(after.code,language);
  const {changes,coarse} = useMemo(()=>changedLines(before.code,after.code),[before,after]);
  const [limit,setLimit] = useState(12);
  const outcome = (run:RunResult) => run.tests.length
    ? run.tests.filter(test=>test.passed).length + "/" + run.tests.length + " 个样例通过"
    : "没有样例结果";
  return <div className="run-diff">
    <p>上次 {outcome(before.result)} → 本次 {outcome(after.result)}</p>
    {before.stdin !== after.stdin && <p>标准输入也有变化，两次输出需结合各自的输入理解。</p>}
    {!changes.length && <p>两次代码相同。</p>}
    {coarse && <p>修改范围较大，展示从首处到末处变化之间的整段代码。</p>}
    {changes.slice(0,limit).map(({side,index})=><div className={side} key={side+index}>
      <span>{side==="before"?"上次 −":"本次 +"}</span><small>{index+1}</small>
      <code>{(side==="before"?oldLines:newLines)[index] || " "}</code>
    </div>)}
    {changes.length>limit && <button type="button" onClick={()=>setLimit(n=>n+40)}>继续查看改动（剩余 {changes.length-limit} 行）</button>}
  </div>;
}

export default function RunDiff({current, attempts, userId, language}:{
  current:Snapshot; attempts: AttemptSummary[]; userId:string; language?:Language;
}) {
  const [previous,setPrevious] = useState<Snapshot>();
  const [message,setMessage] = useState("正在查找上次运行…");
  const [retry,setRetry] = useState(0);
  useEffect(()=>{
    const ctrl = new AbortController();
    const signal = ctrl.signal;
    async function load() {
      setMessage("正在查找上次运行…");
      const older = (list:AttemptSummary[])=>list.find(item=>item.lessonId===current.lessonId);
      const idx = attempts.findIndex(a=>a.id===current.result.id);
      // 学习概览按时间正序保存，分页接口则从新到旧返回。
      let prior = idx<0 ? undefined : older(attempts.slice(0,idx).reverse());
      // 本地概览只缓存最近记录。旧快照按服务端游标向前找，不能把更新的记录当作上次。
      if (!prior && (idx<0 || attempts.length>=500)) {
        let cursor = "", seen = false;
        do {
          const res = await fetch("/api/learning/history"+(cursor?"?cursor="+encodeURIComponent(cursor):""),{signal});
          const page = await res.json();
          if (!res.ok || page.userId!==userId) throw Error();
          const list:AttemptSummary[] = page.items;
          const at = list.findIndex(a=>a.id===current.result.id);
          if (seen || at>=0) prior = older(seen ? list : list.slice(at+1));
          seen ||= at>=0;
          cursor = page.nextCursor;
        } while (!prior && cursor && !signal.aborted);
      }
      if (signal.aborted) return;
      if (!prior) { setMessage("这是这节课的首次运行。"); return; }
      const res = await fetch("/api/learning/attempts/"+encodeURIComponent(prior.id),{signal});
      const snapshot:Snapshot = await res.json();
      if (!res.ok || snapshot.lessonId!==current.lessonId || snapshot.result.id!==prior.id) throw Error();
      if (!signal.aborted) setPrevious(snapshot);
    }
    void load().catch(()=>{if (!signal.aborted) setMessage("");});
    return ()=>ctrl.abort();
  },[attempts,current,userId,retry]);
  if (!previous) return <p role="status">{message || <button type="button" onClick={()=>setRetry(n=>n+1)}>重新读取上次运行</button>}</p>;
  return <Changes before={previous} after={current} language={language}/>;
}
