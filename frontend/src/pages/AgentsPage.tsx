import { IconPlus, IconPencil, IconTrash2, IconX } from "../components/icons";
import { useEffect, useState } from "react";
import { createAgent, deleteAgent, getAgents, updateAgent } from "../api";
import type { Agent, AgentType } from "../types";

const TYPE_LABELS: Record<AgentType, string> = {
  claude_code: "Claude Code",
  hermes:      "Hermes",
  ceo:         "CEO（调度）",
};

const TYPE_TAGS: Record<AgentType, string> = {
  claude_code: "Claude",
  hermes:      "Hermes",
  ceo:         "CEO",
};

const EMPTY_FORM = {
  name: "",
  type: "claude_code" as AgentType,
  working_dir: "~",
  extra_args: "",
  persona_path: "",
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
      persona_path: (a as any).persona_path || "",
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

  const getAgentInitials = (name: string) => {
    return name.split(/\s+/).map((w) => w[0]).join("").toUpperCase().slice(0, 2);
  };

  return (
    <div className="page wide">
      <div className="page-head">
        <div>
          <h1>Agent 市场</h1>
          <div className="sub">{agents.length} 个 Agent 已配置</div>
        </div>
        <div className="actions">
          <button className="btn primary" onClick={openNew}>
            <IconPlus size={14} />
            添加 Agent
          </button>
        </div>
      </div>

      {/* Form modal */}
      {showForm && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="panel" style={{ minWidth: 420 }}>
            <div className="phead" style={{ padding: "16px 20px" }}>
              <h3 style={{ fontSize: 16, fontWeight: 600 }}>{editing ? "编辑 Agent" : "添加 Agent"}</h3>
              <button className="btn sm ghost" onClick={() => setShowForm(false)}>
                <IconX size={14} />
              </button>
            </div>
            <form onSubmit={handleSave}>
              <div style={{ padding: "0 20px 20px" }}>
                <div style={{ marginBottom: 16 }}>
                  <label style={{ display: "block", fontSize: 13, fontWeight: 500, marginBottom: 6, color: "var(--ink)" }}>
                    名称
                  </label>
                  <input
                    type="text"
                    value={form.name}
                    onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                    placeholder="My Claude"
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
                    类型
                  </label>
                  <select
                    value={form.type}
                    onChange={e => setForm(f => ({ ...f, type: e.target.value as AgentType }))}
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
                    <option value="claude_code">Claude Code</option>
                    <option value="hermes">Hermes</option>
                    <option value="ceo">CEO（对话调度，需本机 claude CLI）</option>
                  </select>
                </div>
                <div style={{ marginBottom: 16 }}>
                  <label style={{ display: "block", fontSize: 13, fontWeight: 500, marginBottom: 6, color: "var(--ink)" }}>
                    工作目录
                  </label>
                  <input
                    type="text"
                    className="font-mono"
                    placeholder="~"
                    value={form.working_dir}
                    onChange={e => setForm(f => ({ ...f, working_dir: e.target.value }))}
                    style={{
                      width: "100%",
                      padding: "8px 12px",
                      border: "1px solid var(--line)",
                      borderRadius: 6,
                      fontSize: 12,
                      fontFamily: "var(--font-mono)",
                      background: "var(--bg)",
                      color: "var(--ink)",
                    }}
                  />
                </div>
                <div style={{ marginBottom: 16 }}>
                  <label style={{ display: "block", fontSize: 13, fontWeight: 500, marginBottom: 6, color: "var(--ink)" }}>
                    额外参数
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. --model claude-opus-4-7"
                    value={form.extra_args}
                    onChange={e => setForm(f => ({ ...f, extra_args: e.target.value }))}
                    style={{
                      width: "100%",
                      padding: "8px 12px",
                      border: "1px solid var(--line)",
                      borderRadius: 6,
                      fontSize: 12,
                      fontFamily: "var(--font-mono)",
                      background: "var(--bg)",
                      color: "var(--ink)",
                    }}
                  />
                </div>
                <div style={{ marginBottom: 20 }}>
                  <label style={{ display: "block", fontSize: 13, fontWeight: 500, marginBottom: 6, color: "var(--ink)" }}>
                    人设文件路径
                  </label>
                  <input
                    type="text"
                    placeholder="~/persona.md（支持绝对/相对路径）"
                    value={form.persona_path}
                    onChange={e => setForm(f => ({ ...f, persona_path: e.target.value }))}
                    style={{
                      width: "100%",
                      padding: "8px 12px",
                      border: "1px solid var(--line)",
                      borderRadius: 6,
                      fontSize: 12,
                      fontFamily: "var(--font-mono)",
                      background: "var(--bg)",
                      color: "var(--ink)",
                    }}
                  />
                  <div style={{ fontSize: 11, color: "var(--ink-4)", marginTop: 4, lineHeight: 1.4 }}>
                    提示：MD 文件内容会自动注入到每次对话开头，用于定义 Agent 的性格、说话风格、工作方式等。
                  </div>
                </div>
                <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                  <button type="button" className="btn ghost" onClick={() => setShowForm(false)}>
                    取消
                  </button>
                  <button type="submit" className="btn primary">
                    {editing ? "保存" : "添加"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Agent grid */}
      {agents.length === 0 ? (
        <div className="panel" style={{ padding: 60, textAlign: "center", color: "var(--ink-4)" }}>
          <IconPlus size={32} style={{ margin: "0 auto 16px", opacity: 0.4 }} />
          <p>暂无 Agent，点击上方添加</p>
        </div>
      ) : (
        <div className="market-grid">
          {agents.map(a => (
            <div key={a.id} className="market-card group">
              <div className="top">
                <div className="avatar">{getAgentInitials(a.name)}</div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <h4>{a.name}</h4>
                  <div className="tags">
                    <span className="tag accent">{TYPE_TAGS[a.type]}</span>
                  </div>
                </div>
                <div className="heart idle" />
              </div>
              <p className="tagline">
                {TYPE_LABELS[a.type]}
                {a.working_dir !== "~" ? ` · ${a.working_dir}` : ""}
                {a.extra_args && a.extra_args !== "[]" ? ` ${JSON.parse(a.extra_args).join(" ")}` : ""}
              </p>
              <div className="foot">
                <span style={{ fontSize: 11, color: "var(--ink-4)" }}>
                  {new Date(a.created_at).toLocaleDateString("zh-CN")} 创建
                </span>
                <div className="spacer" />
                <div style={{ display: "flex", gap: 4 }}>
                  <button
                    className="btn sm ghost"
                    style={{ padding: "2px 6px" }}
                    onClick={() => openEdit(a)}
                  >
                    <IconPencil size={12} />
                  </button>
                  <button
                    className="btn sm ghost"
                    style={{ padding: "2px 6px" }}
                    onClick={() => handleDelete(a.id)}
                  >
                    <IconTrash2 size={12} />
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
