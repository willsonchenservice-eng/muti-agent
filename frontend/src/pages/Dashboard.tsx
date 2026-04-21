import { useEffect, useState } from "react";
import { IconFilter, IconPlus, IconTrash2 } from "../components/icons";
import { createTask, deleteTask, getAgents, getTasks } from "../api";
import type { Agent, Task, TaskStatus } from "../types";

interface DashboardProps {
  goto: (route: string) => void;
}

const STATUS_STYLES: Record<TaskStatus, string> = {
  pending:        "queued",
  running:        "running",
  ready:          "queued",
  completed:      "done",
  stopped:        "paused",
  failed:         "failed",
  awaiting_user:  "clarify",
};

function listStatusLabel(status: TaskStatus): string {
  switch (status) {
    case "running":
      return "进行中";
    case "awaiting_user":
      return "待你回复";
    case "completed":
      return "已完成";
    case "failed":
      return "失败";
    case "pending":
    case "ready":
    case "stopped":
    default:
      return "进行中";
  }
}

const AGENT_LABELS: Record<string, string> = {
  claude_code: "Claude Code",
  hermes:      "Hermes",
  ceo:         "CEO",
};

export default function Dashboard({ goto }: DashboardProps) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ title: "", description: "", agent_id: "" });
  const [loading, setLoading] = useState(false);

  const load = async () => {
    const [t, a] = await Promise.all([getTasks(), getAgents()]);
    setTasks(t);
    setAgents(a);
    if (a.length && !form.agent_id) setForm(f => ({ ...f, agent_id: a[0].id }));
  };

  useEffect(() => { load(); }, []);

  const getWsBase = (): string => {
    const httpUrl = localStorage.getItem("muti_backend_url");
    if (httpUrl) {
      return httpUrl.replace("http://", "ws://").replace("https://", "wss://").replace(/\/api\/?$/, "");
    }
    return "ws://localhost:8000";
  };

  useEffect(() => {
    const ws = new WebSocket(`${getWsBase()}/ws/tasks-feed`);
    ws.onmessage = e => {
      try {
        const data = JSON.parse(e.data);
        if (data.type === "invalidate") load();
      } catch {
        load();
      }
    };
    return () => ws.close();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim() || !form.agent_id) return;
    setLoading(true);
    try {
      const { id } = await createTask(form);
      goto(`task:${id}`);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (!confirm("Delete this task?")) return;
    await deleteTask(id);
    load();
  };

  const getAgentInitials = (name: string) => {
    return name.split(/\s+/).map((w) => w[0]).join("").toUpperCase().slice(0, 2);
  };

  const runningCount = tasks.filter((t) => t.status === "running").length;
  const completedCount = tasks.filter((t) => t.status === "completed").length;

  return (
    <div className="page wide">
      <div className="page-head">
        <div>
          <h1>多 Agent 指挥台</h1>
          <div className="sub">{agents.filter((a) => a.type !== "ceo").length} 个 agent 在线 · {runningCount} 个任务进行中 · 今日已完成 {completedCount} 个</div>
        </div>
        <div className="actions">
          <button className="btn" onClick={() => goto("new")}>
            <IconFilter size={14} />
            筛选
          </button>
          <button className="btn primary" onClick={() => setShowForm(true)}>
            <IconPlus size={14} />
            新建任务
          </button>
        </div>
      </div>

      {/* KPI 卡片 */}
      <div className="kpis" style={{ gridTemplateColumns: "repeat(2, 1fr)", gap: 12, marginBottom: 12 }}>
        <div className="kpi">
          <div className="label">进行中任务</div>
          <div className="val">{runningCount}<span className="unit">/ {tasks.length}</span></div>
          <div className="delta">较昨日 ↑ {Math.max(0, runningCount - 1)}</div>
        </div>
        <div className="kpi">
          <div className="label">活跃 Agent</div>
          <div className="val">{agents.length}<span className="unit">agents</span></div>
          <div className="delta">CEO: {agents.filter((a) => a.type === "ceo").length} 个</div>
        </div>
      </div>

      {/* Create form modal */}
      {showForm && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="panel" style={{ minWidth: 400 }}>
            <div className="phead" style={{ padding: "16px 20px" }}>
              <h3 style={{ fontSize: 16, fontWeight: 600 }}>新建任务</h3>
              <button className="btn sm ghost" onClick={() => setShowForm(false)}>
                <IconTrash2 size={14} />
              </button>
            </div>
            <div style={{ padding: "0 20px 20px" }}>
              <form onSubmit={handleCreate}>
                <div style={{ marginBottom: 16 }}>
                  <label style={{ display: "block", fontSize: 13, fontWeight: 500, marginBottom: 6, color: "var(--ink)" }}>
                    标题
                  </label>
                  <input
                    type="text"
                    value={form.title}
                    onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
                    placeholder="任务标题"
                    required
                    autoFocus
                    style={{
                      width: "100%",
                      padding: "8px 12px",
                      border: "1px solid var(--line)",
                      borderRadius: 6,
                      fontSize: 13,
                      background: "var(--bg)",
                      color: "var(--ink)",
                    }}
                  />
                </div>
                <div style={{ marginBottom: 16 }}>
                  <label style={{ display: "block", fontSize: 13, fontWeight: 500, marginBottom: 6, color: "var(--ink)" }}>
                    描述
                  </label>
                  <textarea
                    value={form.description}
                    onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                    placeholder="Agent 需要做什么？"
                    rows={3}
                    style={{
                      width: "100%",
                      padding: "8px 12px",
                      border: "1px solid var(--line)",
                      borderRadius: 6,
                      fontSize: 13,
                      background: "var(--bg)",
                      color: "var(--ink)",
                      resize: "vertical",
                      minHeight: 80,
                    }}
                  />
                </div>
                <div style={{ marginBottom: 20 }}>
                  <label style={{ display: "block", fontSize: 13, fontWeight: 500, marginBottom: 6, color: "var(--ink)" }}>
                    Agent
                  </label>
                  <select
                    value={form.agent_id}
                    onChange={e => setForm(f => ({ ...f, agent_id: e.target.value }))}
                    required
                    style={{
                      width: "100%",
                      padding: "8px 12px",
                      border: "1px solid var(--line)",
                      borderRadius: 6,
                      fontSize: 13,
                      background: "var(--bg)",
                      color: "var(--ink)",
                    }}
                  >
                    {agents.map(a => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({AGENT_LABELS[a.type] ?? a.type})
                      </option>
                    ))}
                  </select>
                </div>
                <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                  <button type="button" className="btn ghost" onClick={() => setShowForm(false)}>
                    取消
                  </button>
                  <button type="submit" className="btn primary" disabled={loading || agents.length === 0}>
                    {loading ? "创建中…" : "创建并打开"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* 主内容：任务列表 + Agent 车间 */}
      <div className="dash-grid" style={{ gap: 12 }}>
        {/* 任务列表 */}
        <div className="panel">
          <div className="phead">
            <h3>我的任务</h3>
            <div className="spacer" />
            <button className="btn sm ghost" onClick={() => goto("tasks")}>查看全部</button>
          </div>
          <div className="pbody">
            {tasks.length === 0 ? (
              <div style={{ padding: 20, textAlign: "center", color: "var(--ink-4)", fontSize: 13 }}>暂无任务</div>
            ) : (
              tasks.slice(0, 7).map((t) => {
                return (
                  <div
                    key={t.id}
                    onClick={() => goto(`task:${t.id}`)}
                    style={{ display: "flex", alignItems: "center", cursor: "pointer", borderRadius: 6, margin: "0 6px", padding: "12px 12px" }}
                    onMouseEnter={(e) => e.currentTarget.style.background = "var(--bg-sub)"}
                    onMouseLeave={(e) => e.currentTarget.style.background = "transparent"}
                  >
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: (t.last_summary || t.description) ? 4 : 0 }}>
                        <span className={`pill ${STATUS_STYLES[t.status]}`} style={{ padding: "1px 6px", fontSize: 10 }}>
                          {listStatusLabel(t.status)}
                        </span>
                        <span style={{ fontWeight: 600, fontSize: 13, color: "var(--ink)", flex: 1, minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{t.title}</span>
                        <span style={{ fontSize: 11, color: "var(--ink-5)", fontFamily: "var(--font-mono)", flexShrink: 0 }}>
                          {new Date(t.updated_at).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}
                        </span>
                      </div>
                      {(t.last_summary || t.description) && (
                        <div style={{ fontSize: 12, color: "var(--ink-4)" }}>
                          {((t.last_summary || t.description) || "").length > 80
                            ? ((t.last_summary || t.description) || "").slice(0, 80) + "…"
                            : (t.last_summary || t.description)}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Agent 车间 */}
        <div className="panel">
          <div className="phead">
            <h3>Agent 车间</h3>
            <div className="spacer" />
            <button className="btn sm ghost" onClick={() => goto("market")}>全部</button>
          </div>
          <div className="pbody" style={{ padding: "6px 0" }}>
            {agents.length === 0 ? (
              <div style={{ padding: 20, textAlign: "center", color: "var(--ink-4)", fontSize: 13 }}>暂无 Agent</div>
            ) : (
              agents.slice(0, 6).map((a) => (
                <div key={a.id} className="agent-card" onClick={() => goto("market")} style={{ margin: "0 12px 8px", borderRadius: 8 }}>
                  <div className="top">
                    <div className="avatar">{getAgentInitials(a.name)}</div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="name">{a.name}</div>
                      <div className="kind" style={{ fontSize: 11, color: "var(--ink-4)" }}>{AGENT_LABELS[a.type] ?? a.type}</div>
                    </div>
                    <div className="heart idle" />
                  </div>
                  <div className="thought">
                    Ready for tasks
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
