import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import type { OrchestrationChild, TaskStatus } from "../types";

const AGENT_LABELS: Record<string, string> = {
  claude_code: "Claude Code",
  hermes: "Hermes",
  ceo: "CEO",
};

const STATUS_CLASS: Record<TaskStatus, string> = {
  pending: "text-zinc-400",
  running: "text-orange-600",
  ready: "text-zinc-500",
  completed: "text-emerald-600",
  stopped: "text-amber-600",
  failed: "text-red-600",
  awaiting_user: "text-violet-600",
};

function truncate(s: string, n: number) {
  const t = s.trim();
  if (t.length <= n) return t;
  return t.slice(0, n) + "…";
}

export default function CeoOrchestrationPanel({
  items,
  reviewBusy,
  onCeoReview,
}: {
  items: OrchestrationChild[];
  reviewBusy: boolean;
  onCeoReview: () => void;
}) {
  return (
    <div className="border-b border-zinc-200 bg-white px-5 py-3 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-medium text-zinc-800">任务编排</h2>
        <Button
          type="button"
          size="sm"
          onClick={onCeoReview}
          disabled={reviewBusy || items.length === 0}
        >
          {reviewBusy ? "检查中…" : "CEO 检查"}
        </Button>
      </div>
      <p className="text-xs text-zinc-500">
        子任务由 CEO 回复中的 <code className="text-zinc-600">&lt;&lt;&lt;CEO_DISPATCH&gt;&gt;&gt;</code>{" "}
        创建；「交办说明」来自 JSON 里的 description；「执行摘录」为子任务末条 agent 回复（已去 meta）。
      </p>

      {items.length === 0 ? (
        <p className="text-sm text-zinc-400">尚无已派发的子任务。</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-zinc-200">
          <table className="min-w-full text-xs text-left">
            <thead className="bg-zinc-50 text-zinc-600 border-b border-zinc-200">
              <tr>
                <th className="px-3 py-2 font-medium">子任务</th>
                <th className="px-3 py-2 font-medium">执行代理</th>
                <th className="px-3 py-2 font-medium">状态</th>
                <th className="px-3 py-2 font-medium max-w-[200px]">交办说明</th>
                <th className="px-3 py-2 font-medium">执行摘录</th>
                <th className="px-3 py-2 font-medium w-16">打开</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 bg-white">
              {items.map(c => (
                <tr key={c.id} className="align-top">
                  <td className="px-3 py-2 text-zinc-800 font-medium">{c.title}</td>
                  <td className="px-3 py-2 text-zinc-600 whitespace-nowrap">
                    {c.agent_name}{" "}
                    <span className="text-zinc-400">
                      ({AGENT_LABELS[c.agent_type] ?? c.agent_type})
                    </span>
                  </td>
                  <td className={`px-3 py-2 whitespace-nowrap ${STATUS_CLASS[c.status]}`}>
                    {c.status}
                  </td>
                  <td className="px-3 py-2 text-zinc-600 max-w-[240px]">
                    {truncate(c.description || "（无）", 220)}
                  </td>
                  <td className="px-3 py-2 text-zinc-600 max-w-[320px]">
                    {c.result_excerpt ? truncate(c.result_excerpt, 400) : "—"}
                  </td>
                  <td className="px-3 py-2">
                    <Link
                      to={`/tasks/${c.id}`}
                      className="text-primary hover:underline"
                    >
                      查看
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
