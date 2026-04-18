import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { createTask, deleteTask, getAgents, getTasks } from "../api";
import type { Agent, Task, TaskStatus } from "../types";

const STATUS_STYLES: Record<TaskStatus, string> = {
  pending:        "bg-zinc-200 text-zinc-700",
  running:        "bg-orange-100 text-orange-800 animate-pulse",
  ready:          "bg-zinc-100 text-zinc-600",
  completed:      "bg-emerald-100 text-emerald-800",
  stopped:        "bg-amber-100 text-amber-800",
  failed:         "bg-red-100 text-red-800",
  awaiting_user:  "bg-violet-100 text-violet-800",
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

export default function Dashboard() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ title: "", description: "", agent_id: "" });
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const load = async () => {
    const [t, a] = await Promise.all([getTasks(), getAgents()]);
    setTasks(t);
    setAgents(a);
    if (a.length && !form.agent_id) setForm(f => ({ ...f, agent_id: a[0].id }));
  };

  useEffect(() => { load(); }, []);

  useEffect(() => {
    const ws = new WebSocket("ws://localhost:8000/ws/tasks-feed");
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
      navigate(`/tasks/${id}`);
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

  return (
    <div className="h-full flex flex-col p-6 overflow-auto bg-[#fafafa]">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-xl font-semibold text-zinc-900">Tasks</h1>
        <button
          onClick={() => setShowForm(true)}
          className="px-4 py-2 bg-[#c15f3c] hover:bg-[#a85032] text-white text-sm font-medium rounded-lg transition-colors"
        >
          + New Task
        </button>
      </div>

      {/* Create form */}
      {showForm && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <div className="bg-white border border-zinc-200 shadow-lg rounded-xl p-6 w-full max-w-md">
            <h2 className="text-lg font-semibold text-zinc-900 mb-4">New Task</h2>
            <form onSubmit={handleCreate} className="flex flex-col gap-3">
              <div>
                <label className="block text-xs text-zinc-500 mb-1">Title</label>
                <input
                  className="w-full bg-white border border-zinc-200 rounded-lg px-3 py-2 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-orange-200 focus:border-[#c15f3c]"
                  placeholder="Task title"
                  value={form.title}
                  onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
                  required
                  autoFocus
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-500 mb-1">Description</label>
                <textarea
                  className="w-full bg-white border border-zinc-200 rounded-lg px-3 py-2 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-orange-200 resize-none"
                  placeholder="What should the agent do?"
                  rows={3}
                  value={form.description}
                  onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-500 mb-1">Agent</label>
                {agents.length === 0 ? (
                  <p className="text-xs text-amber-700">No agents configured. <a href="/agents" className="underline">Add one first.</a></p>
                ) : (
                  <select
                    className="w-full bg-white border border-zinc-200 rounded-lg px-3 py-2 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-orange-200"
                    value={form.agent_id}
                    onChange={e => setForm(f => ({ ...f, agent_id: e.target.value }))}
                    required
                  >
                    {agents.map(a => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({AGENT_LABELS[a.type] ?? a.type})
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <div className="flex justify-end gap-2 mt-2">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="px-4 py-2 text-sm text-zinc-500 hover:text-zinc-800 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading || agents.length === 0}
                  className="px-4 py-2 bg-[#c15f3c] hover:bg-[#a85032] disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors"
                >
                  {loading ? "Creating…" : "Create & Open"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Task list */}
      {tasks.length === 0 ? (
        <div className="flex-1 flex items-center justify-center text-zinc-400">
          <div className="text-center">
            <div className="text-4xl mb-3">🤖</div>
            <p className="text-sm">No tasks yet. Create one to get started.</p>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {tasks.map(task => (
            <div
              key={task.id}
              onClick={() => navigate(`/tasks/${task.id}`)}
              className="bg-white border border-zinc-200 hover:border-zinc-300 shadow-sm rounded-xl px-5 py-4 cursor-pointer transition-colors group"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_STYLES[task.status]}`}>
                      {listStatusLabel(task.status)}
                    </span>
                    <span className="text-xs text-zinc-500">
                      {AGENT_LABELS[task.agent_type] ?? task.agent_type} · {task.agent_name}
                    </span>
                  </div>
                  <p className="text-zinc-900 font-medium truncate">{task.title}</p>
                  {(task.last_summary || task.description) && (
                    <p className="text-zinc-500 text-sm mt-0.5 truncate">
                      {task.last_summary || task.description}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <span className="text-xs text-zinc-400">
                    {new Date(task.updated_at).toLocaleString()}
                  </span>
                  <button
                    onClick={e => handleDelete(e, task.id)}
                    className="opacity-0 group-hover:opacity-100 text-zinc-400 hover:text-red-600 transition-all text-sm px-1"
                  >
                    ✕
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
