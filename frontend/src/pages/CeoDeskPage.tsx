import { useEffect, useState } from "react";
import { IconCrown } from "../components/icons";
import { createTask, getAgents, getTask } from "../api";

/** Sidebar uses the same key to highlight CEO while viewing this task. */
export const MUTI_CEO_TASK_ID_KEY = "muti_ceo_task_id";

interface CeoDeskPageProps {
  goto?: (route: string) => void;
}

/**
 * Opens a persistent task bound to the CEO agent so the sidebar can link here directly.
 */
export default function CeoDeskPage({ goto }: CeoDeskPageProps) {
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      setError(null);
      try {
        const agents = await getAgents();
        const ceo = agents.find(a => a.type === "ceo");
        if (!ceo) {
          setError("请先在 Agents 页面添加类型为 CEO 的代理。");
          return;
        }

        let tid = localStorage.getItem(MUTI_CEO_TASK_ID_KEY);
        if (tid) {
          try {
            await getTask(tid);
            if (!cancelled) {
              localStorage.setItem(MUTI_CEO_TASK_ID_KEY, tid);
              goto?.(`task:${tid}`);
            }
            return;
          } catch {
            localStorage.removeItem(MUTI_CEO_TASK_ID_KEY);
          }
        }

        const { id } = await createTask({
          title: "CEO 工作台",
          description: "与 CEO 对话，由 CEO 理解目标并派发给执行代理。",
          agent_id: ceo.id,
        });
        if (!cancelled) {
          localStorage.setItem(MUTI_CEO_TASK_ID_KEY, id);
          goto?.(`task:${id}`);
        }
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : "无法打开 CEO 对话");
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [goto]);

  if (error) {
    return (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: "100%", padding: "0 24px", gap: 16, textAlign: "center" }}>
        <IconCrown style={{ width: 48, height: 48, color: "var(--ink-4)" }} />
        <p style={{ color: "var(--err)", maxWidth: 400, fontSize: 13 }}>{error}</p>
        <button className="btn primary" onClick={() => goto?.("market")}>
          前往 Agent 市场
        </button>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%", color: "var(--ink-4)", fontSize: 13 }}>
      正在打开 CEO 工作台…
    </div>
  );
}
