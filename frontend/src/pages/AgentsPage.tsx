import { useEffect, useState } from "react";
import { createAgent, deleteAgent, getAgents, updateAgent } from "../api";
import type { Agent, AgentType } from "../types";

const TYPE_LABELS: Record<AgentType, string> = {
  claude_code: "Claude Code",
  hermes:      "Hermes",
  ceo:         "CEO（调度）",
};

const EMPTY_FORM = {
  name: "",
  type: "claude_code" as AgentType,
  working_dir: "~",
  extra_args: "",
};

export default function AgentsPage() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [editing, setEditing] = useState<Agent | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);

  const load = async () => setAgents(await getAgents());
  useEffect(() => { load(); }, []);

  const openNew = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setShowForm(true);
  };

  const openEdit = (a: Agent) => {
    setEditing(a);
    setForm({
      name: a.name,
      type: a.type,
      working_dir: a.working_dir,
      extra_args: JSON.parse(a.extra_args || "[]").join(" "),
    });
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const extra_args = form.extra_args.trim()
      ? form.extra_args.trim().split(/\s+/)
      : [];
    const payload = { ...form, extra_args };
    if (editing) {
      await updateAgent(editing.id, payload as never);
    } else {
      await createAgent(payload as never);
    }
    setShowForm(false);
    load();
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this agent?")) return;
    await deleteAgent(id);
    load();
  };

  return (
    <div className="h-full flex flex-col p-6 overflow-auto bg-[#fafafa]">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-xl font-semibold text-zinc-900">Agents</h1>
        <button
          onClick={openNew}
          className="px-4 py-2 bg-[#c15f3c] hover:bg-[#a85032] text-white text-sm font-medium rounded-lg transition-colors"
        >
          + Add Agent
        </button>
      </div>

      {/* Form modal */}
      {showForm && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <div className="bg-white border border-zinc-200 shadow-lg rounded-xl p-6 w-full max-w-md">
            <h2 className="text-lg font-semibold text-zinc-900 mb-4">
              {editing ? "Edit Agent" : "Add Agent"}
            </h2>
            <form onSubmit={handleSave} className="flex flex-col gap-3">
              <div>
                <label className="block text-xs text-zinc-500 mb-1">Name</label>
                <input
                  className="w-full bg-white border border-zinc-200 rounded-lg px-3 py-2 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-orange-200"
                  placeholder="My Claude"
                  value={form.name}
                  onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                  required
                  autoFocus
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-500 mb-1">Type</label>
                <select
                  className="w-full bg-white border border-zinc-200 rounded-lg px-3 py-2 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-orange-200"
                  value={form.type}
                  onChange={e => setForm(f => ({ ...f, type: e.target.value as AgentType }))}
                >
                  <option value="claude_code">Claude Code</option>
                  <option value="hermes">Hermes</option>
                  <option value="ceo">CEO（对话调度，需本机 claude CLI）</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-zinc-500 mb-1">Working Directory</label>
                <input
                  className="w-full bg-white border border-zinc-200 rounded-lg px-3 py-2 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-orange-200 font-mono"
                  placeholder="~"
                  value={form.working_dir}
                  onChange={e => setForm(f => ({ ...f, working_dir: e.target.value }))}
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-500 mb-1">
                  Extra Args <span className="text-zinc-400">(space-separated)</span>
                </label>
                <input
                  className="w-full bg-white border border-zinc-200 rounded-lg px-3 py-2 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-orange-200 font-mono"
                  placeholder="e.g. --model claude-opus-4-7"
                  value={form.extra_args}
                  onChange={e => setForm(f => ({ ...f, extra_args: e.target.value }))}
                />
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
                  className="px-4 py-2 bg-[#c15f3c] hover:bg-[#a85032] text-white text-sm font-medium rounded-lg transition-colors"
                >
                  {editing ? "Save" : "Add"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Agent list */}
      {agents.length === 0 ? (
        <div className="flex-1 flex items-center justify-center text-zinc-400">
          <div className="text-center">
            <div className="text-4xl mb-3">🤖</div>
            <p className="text-sm">No agents yet. Add one to get started.</p>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {agents.map(a => (
            <div
              key={a.id}
              className="bg-white border border-zinc-200 shadow-sm rounded-xl px-5 py-4 flex items-center justify-between group"
            >
              <div>
                <div className="flex items-center gap-2 mb-0.5">
                  <span className="text-zinc-900 font-medium">{a.name}</span>
                  <span className="text-xs bg-zinc-100 text-zinc-600 px-2 py-0.5 rounded-full">
                    {TYPE_LABELS[a.type]}
                  </span>
                </div>
                <p className="text-xs text-zinc-500 font-mono">
                  {a.type === "claude_code" ? "claude" : a.type === "ceo" ? "ceo" : "hermes"}
                  {a.working_dir !== "~" ? ` · ${a.working_dir}` : ""}
                  {a.extra_args && a.extra_args !== "[]" ? ` ${JSON.parse(a.extra_args).join(" ")}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                <button
                  onClick={() => openEdit(a)}
                  className="text-xs text-zinc-500 hover:text-zinc-900 px-2 py-1 rounded transition-colors"
                >
                  Edit
                </button>
                <button
                  onClick={() => handleDelete(a.id)}
                  className="text-xs text-zinc-500 hover:text-red-600 px-2 py-1 rounded transition-colors"
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
