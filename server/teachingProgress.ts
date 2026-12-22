import type { Response } from "express";
import { teachingProgressType, type TeachingProgress } from "../shared/teachingProgress.ts";

export function teachingResponse(res: Response, accept: string | undefined) {
  let started = false;
  return {
    report(progress: TeachingProgress) {
      if (!accept?.split(",").some(type => type.trim() === teachingProgressType) || res.destroyed || res.writableEnded) return;
      if (!started) {
        started = true;
        res.set({"Content-Type": `${teachingProgressType}; charset=utf-8`, "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no"});
      }
      res.write(JSON.stringify({ type: "progress", progress }) + "\n");
    },
    finish(payload: object, status = 200) {
      if (res.destroyed || res.writableEnded) return;
      // 阶段可以先发，最终动作仍必须经过原有校验。兼容只接收 JSON 的旧客户端。
      if (started) res.end(JSON.stringify({ type: "result", status, payload }) + "\n");
      else res.status(status).json(payload);
    },
  };
}
