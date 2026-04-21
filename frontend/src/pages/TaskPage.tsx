import { IconArrowLeft, IconTerminal, IconCheck } from "../components/icons";
import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import CeoOrchestrationPanel from "../components/CeoOrchestrationPanel";
import TaskPtyPanel from "../components/TaskPtyPanel";
import { ceoReview, completeTaskManual, getOrchestration, getTask } from "../api";
import type { Message, TaskDetail, TaskStatus } from "../types";

const AGENT_LABELS: Record<string, string> = {
  claude_code: "Claude Code",
  hermes:      "Hermes",
  ceo:         "CEO",
};

const STATUS_PILL: Record<TaskStatus, string> = {
  pending:        "",
  running:        "running",
  ready:          "",
  completed:      "done",
  stopped:        "",
  failed:         "failed",
  awaiting_user:  "",
};

type ConnState = "connecting" | "connected" | "disconnected";

interface StreamingMessage {
  id: string;
  role: "agent";
  content: string;
  streaming: boolean;
  rawContent?: string;
}

interface TaskPageProps {
  id: string;
  goto?: (route: string) => void;
}

export default function TaskPage({ id, goto }: TaskPageProps) {
  const [task, setTask] = useState<TaskDetail | null>(null);
  const [messages, setMessages] = useState<(Message | StreamingMessage)[]>([]);
  const [generating, setGenerating] = useState(false);
  const [connState, setConnState] = useState<ConnState>("connecting");
  const [input, setInput] = useState("");
  const [showMeta, setShowMeta] = useState(
    () => localStorage.getItem("muti_show_meta") === "1",
  );
  const [reviewBusy, setReviewBusy] = useState(false);
  const [shellOpen, setShellOpen] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!id) return;
    getTask(id).then(setTask);
  }, [id]);

  useEffect(() => {
    setShellOpen(false);
  }, [id]);

  useEffect(() => {
    if (!id || task?.agent_type !== "ceo") return;
    const tick = async () => {
      try {
        const { children } = await getOrchestration(id);
        setTask(prev =>
          prev ? { ...prev, orchestration_children: children } : null,
        );
      } catch {
        /* ignore */
      }
    };
    const iv = setInterval(tick, 4000);
    return () => clearInterval(iv);
  }, [id, task?.agent_type]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    if (!id) return;
    setConnState("connecting");

    const getWsBase = (): string => {
  const httpUrl = localStorage.getItem("muti_backend_url");
  if (httpUrl) {
    return httpUrl.replace("http://", "ws://").replace("https://", "wss://").replace(/\/api\/?$/, "");
  }
  return "ws://localhost:8000";
};

const ws = new WebSocket(`${getWsBase()}/ws/tasks/${id}`);
    wsRef.current = ws;

    ws.onopen = () => setConnState("connected");
    ws.onclose = () => { setConnState("disconnected"); setGenerating(false); };
    ws.onerror = () => { setConnState("disconnected"); setGenerating(false); };

    ws.onmessage = e => {
      const msg = JSON.parse(e.data);

      if (msg.type === "history") {
        setMessages(msg.messages);
      } else if (msg.type === "status") {
        setGenerating(msg.generating ?? false);
      } else if (msg.type === "message") {
        setMessages(prev => {
          const exists = prev.find(m => m.id === msg.id);
          if (exists) return prev;
          return [...prev, {
            id: msg.id,
            task_id: id!,
            role: msg.role,
            content: msg.content,
            timestamp: "",
            rawContent: (msg as { rawContent?: string }).rawContent,
          }];
        });
      } else if (msg.type === "chunk") {
        setMessages(prev => {
          const idx = prev.findIndex(m => m.id === msg.id);
          if (idx === -1) {
            return [...prev, {
              id: msg.id,
              task_id: id!,
              role: "agent" as const,
              content: msg.data,
              streaming: true,
            }];
          }
          const updated = [...prev];
          const m = updated[idx] as StreamingMessage;
          updated[idx] = { ...m, content: m.content + msg.data, streaming: true };
          return updated;
        });
      } else if (msg.type === "done") {
        setMessages(prev => prev.map(m =>
          m.id === msg.id ? {
            ...m,
            content: (msg as { content?: string }).content ?? (m as StreamingMessage).content,
            streaming: false,
            rawContent: (msg as { rawContent?: string }).rawContent,
          } : m
        ));
      } else if (msg.type === "error") {
        setMessages(prev => [...prev, {
          id: crypto.randomUUID(),
          role: "agent" as const,
          content: `⚠ Error: ${msg.message}`,
          streaming: false,
        }]);
        setGenerating(false);
      }
    };

    return () => ws.close();
  }, [id]);

  const sendMessage = () => {
    const text = input.trim();
    if (!text || wsRef.current?.readyState !== WebSocket.OPEN || generating) return;
    wsRef.current.send(JSON.stringify({ type: "send", content: text }));
    setInput("");
    setTimeout(() => inputRef.current?.focus(), 50);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const handleCeoReview = async () => {
    if (!id) return;
    setReviewBusy(true);
    try {
      await ceoReview(id);
      const t = await getTask(id);
      setTask(t);
      setMessages(t.messages);
    } catch (e) {
      alert(e instanceof Error ? e.message : "CEO 检查失败");
    } finally {
      setReviewBusy(false);
    }
  };

  const handleManualComplete = async () => {
    if (!id) return;
    if (!confirm("将本任务手动标记为「已完成」？")) return;
    const summary = window.prompt("可选：结案摘要（留空则不改 last_summary）", "") ?? "";
    try {
      await completeTaskManual(id, summary.trim());
      const t = await getTask(id);
      setTask(t);
    } catch (e) {
      alert(e instanceof Error ? e.message : "操作失败");
    }
  };

  const connColor = connState === "connecting" ? "var(--warn)"
    : connState === "connected" ? (generating ? "var(--accent)" : "var(--ok)")
    : "var(--err)";

  const connLabel = connState === "connecting" ? "连接中"
    : connState === "connected" ? (generating ? "生成中…" : "已连接")
    : "已断开";

  return (
    <div className="chat" style={{ height: "100%" }}>
      {/* Header */}
      <div className="chat-head">
        <button
          className="btn ghost"
          style={{ padding: "4px 8px" }}
          onClick={() => goto?.("dashboard")}
        >
          <IconArrowLeft size={14} />
        </button>
        <div className="meta" style={{ flex: 1, minWidth: 0 }}>
          <div className="name" style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {task?.title ?? "…"}
            <span style={{ fontSize: 11, color: "var(--ink-4)", fontWeight: 400 }}>
              {AGENT_LABELS[task?.agent_type ?? ""] ?? task?.agent_type}
            </span>
            {task?.status && STATUS_PILL[task.status] && (
              <span className={`pill ${STATUS_PILL[task.status]}`} style={{ padding: "2px 8px", fontSize: 10 }}>
                {task.status}
              </span>
            )}
          </div>
          <div className="who">
            <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span style={{ width: 8, height: 8, borderRadius: "50%", background: connColor }} />
              {connLabel}
            </span>
          </div>
        </div>
        <div className="right" style={{ gap: 8 }}>
          <button
            className="btn ghost"
            style={{ padding: "4px 10px", fontSize: 12 }}
            onClick={() => {
              const v = !showMeta;
              setShowMeta(v);
              localStorage.setItem("muti_show_meta", v ? "1" : "0");
            }}
          >
            {showMeta ? "隐藏 meta" : "显示 meta"}
          </button>
          <button
            className="btn"
            style={{ padding: "4px 10px", fontSize: 12 }}
            onClick={handleManualComplete}
          >
            <IconCheck size={12} />
            标记完成
          </button>
          {task?.agent_type === "ceo" && (
            <button
              className="btn accent"
              style={{ padding: "4px 10px", fontSize: 12 }}
              onClick={handleCeoReview}
              disabled={reviewBusy}
            >
              {reviewBusy ? "检查中…" : "CEO 检查"}
            </button>
          )}
        </div>
      </div>

      {task?.agent_type === "ceo" && (
        <CeoOrchestrationPanel
          items={task.orchestration_children ?? []}
          reviewBusy={reviewBusy}
          onCeoReview={handleCeoReview}
        />
      )}

      {/* Messages */}
      <div className="chat-body">
        {messages.length === 0 && !generating && (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%", color: "var(--ink-4)", fontSize: 13 }}>
            {connState === "connecting" ? "连接中…" : "等待对话开始…"}
          </div>
        )}

        {messages.map(msg => (
          <MessageBubble key={msg.id} msg={msg} showMeta={showMeta} />
        ))}

        {generating && !messages.find(m => (m as StreamingMessage).streaming) && (
          <div className="msg">
            <div className="av ag">🤖</div>
            <div className="bubble">
              <div className="content" style={{ fontSize: 13 }}>
                <ThinkingDots />
              </div>
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Shell + Input */}
      <div className="chat-input">
        {shellOpen && id && (
          <div style={{ marginBottom: 12, borderRadius: 8, overflow: "hidden", border: "1px solid var(--line)" }}>
            <div style={{ padding: "6px 12px", fontSize: 11, color: "var(--ink-4)", borderBottom: "1px solid var(--line)", display: "flex", alignItems: "center", justifyContent: "space-between", background: "var(--bg-sub)" }}>
              <span style={{ fontWeight: 500, color: "var(--ink-2)" }}>Shell</span>
              <span style={{ fontFamily: "var(--font-mono)" }} title={task?.working_dir}>
                {task?.working_dir ?? "…"}
              </span>
            </div>
            <div style={{ height: 220, background: "#0E0F12" }}>
              <TaskPtyPanel taskId={id} />
            </div>
          </div>
        )}
        <div className="box">
          <textarea
            ref={inputRef}
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            rows={1}
            placeholder={
              connState !== "connected" ? "未连接"
                : generating ? "Agent 正在生成回复…"
                : "输入消息，Enter 发送（Shift+Enter 换行）"
            }
            disabled={connState !== "connected" || generating}
            style={{
              fontSize: 13,
              lineHeight: 1.5,
              minHeight: 24,
              maxHeight: 140,
            }}
            autoFocus
          />
        </div>
        <div className="tools">
          <button
            className={`btn ${shellOpen ? "accent" : "ghost"}`}
            style={{ padding: "4px 10px", fontSize: 12 }}
            onClick={() => setShellOpen(o => !o)}
            disabled={!id}
          >
            <IconTerminal size={12} />
            Shell
          </button>
          <div className="spacer" />
          <button
            className="btn primary"
            style={{ padding: "4px 14px", fontSize: 12 }}
            onClick={sendMessage}
            disabled={!input.trim() || connState !== "connected" || generating}
          >
            发送
          </button>
        </div>
      </div>
    </div>
  );
}

function ThinkingDots() {
  return (
    <div style={{
      display: "flex",
      alignItems: "center",
      gap: 6,
      fontSize: 13,
      color: "var(--ink-3)",
    }}>
      <span>AI 正在思考</span>
      <span style={{ display: "flex", gap: 3 }}>
        <span style={{
          width: 6, height: 6, borderRadius: "50%", background: "var(--accent)",
          animation: "bounce 1.4s infinite ease-in-out both",
          animationDelay: "-0.32s",
        }} />
        <span style={{
          width: 6, height: 6, borderRadius: "50%", background: "var(--accent)",
          animation: "bounce 1.4s infinite ease-in-out both",
          animationDelay: "-0.16s",
        }} />
        <span style={{
          width: 6, height: 6, borderRadius: "50%", background: "var(--accent)",
          animation: "bounce 1.4s infinite ease-in-out both",
          animationDelay: "0s",
        }} />
      </span>
      <style>{`
        @keyframes bounce {
          0%, 80%, 100% { transform: scale(0); }
          40% { transform: scale(1); }
        }
      `}</style>
    </div>
  );
}

function MessageBubble({ msg, showMeta }: { msg: Message | StreamingMessage; showMeta: boolean }) {
  const isUser = msg.role === "user";
  const isStreaming = "streaming" in msg && msg.streaming;
  const raw = "rawContent" in msg ? msg.rawContent : undefined;
  const display = !isUser && showMeta && raw ? raw : msg.content;

  if (isUser) {
    return (
      <div className="msg" style={{ justifyContent: "flex-end" }}>
        <div className="bubble">
          <div className="name-line" style={{ justifyContent: "flex-end" }}>
            <span style={{ color: "var(--ink-3)" }}>You</span>
          </div>
          <div className="content" style={{
            background: "var(--accent)",
            color: "white",
            borderRadius: "12px",
            borderTopRightRadius: 2,
            padding: "10px 14px",
          }}>
            {display}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="msg">
      <div className="av ag">🤖</div>
      <div className="bubble">
        <div className="name-line">
          <b>Agent</b>
        </div>
        <div
          className="content markdown-content"
          style={{
            background: "var(--bg-elev)",
            border: "1px solid var(--line)",
            borderRadius: "12px",
            borderTopLeftRadius: 2,
            padding: "10px 14px",
            lineHeight: 1.6,
          }}
        >
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            components={{
              h1: ({ children }) => (
                <h1 style={{
                  fontSize: 20,
                  margin: "20px 0 12px",
                  fontWeight: 700,
                  color: "var(--ink)",
                  lineHeight: 1.4,
                }}>
                  {children}
                </h1>
              ),
              h2: ({ children }) => (
                <h2 style={{
                  fontSize: 18,
                  margin: "18px 0 10px",
                  fontWeight: 600,
                  color: "var(--ink)",
                  lineHeight: 1.4,
                }}>
                  {children}
                </h2>
              ),
              h3: ({ children }) => (
                <h3 style={{
                  fontSize: 16,
                  margin: "16px 0 8px",
                  fontWeight: 600,
                  color: "var(--ink)",
                  lineHeight: 1.4,
                }}>
                  {children}
                </h3>
              ),
              h4: ({ children }) => (
                <h4 style={{
                  fontSize: 15,
                  margin: "14px 0 6px",
                  fontWeight: 600,
                  color: "var(--ink)",
                }}>
                  {children}
                </h4>
              ),
              p: ({ children }) => (
                <p style={{
                  margin: "12px 0",
                  lineHeight: 1.75,
                  color: "var(--ink-2)",
                }}>
                  {children}
                </p>
              ),
              ul: ({ children }) => (
                <ul style={{
                  margin: "12px 0",
                  paddingLeft: 24,
                  lineHeight: 1.75,
                }}>
                  {children}
                </ul>
              ),
              ol: ({ children }) => (
                <ol style={{
                  margin: "12px 0",
                  paddingLeft: 24,
                  lineHeight: 1.75,
                }}>
                  {children}
                </ol>
              ),
              li: ({ children }) => (
                <li style={{
                  margin: "6px 0",
                  color: "var(--ink-2)",
                }}>
                  {children}
                </li>
              ),
              code: ({ className, children }) => {
                const isInline = !className;
                if (isInline) {
                  return (
                    <code style={{
                      background: "var(--bg-sub)",
                      padding: "2px 6px",
                      borderRadius: 4,
                      fontFamily: "var(--font-mono)",
                      fontSize: 13,
                      color: "var(--accent)",
                      fontWeight: 500,
                    }}>
                      {children}
                    </code>
                  );
                }
                return (
                  <code style={{
                    fontFamily: "var(--font-mono)",
                    fontSize: 13,
                  }}>
                    {children}
                  </code>
                );
              },
              pre: ({ children }) => (
                <pre style={{
                  background: "var(--bg-sub)",
                  padding: "16px",
                  borderRadius: 8,
                  overflow: "auto",
                  fontSize: 13,
                  fontFamily: "var(--font-mono)",
                  margin: "16px 0",
                  lineHeight: 1.6,
                  border: "1px solid var(--line)",
                }}>
                  {children}
                </pre>
              ),
              strong: ({ children }) => (
                <strong style={{
                  fontWeight: 600,
                  color: "var(--ink)",
                }}>
                  {children}
                </strong>
              ),
              a: ({ href, children }) => (
                <a
                  href={href}
                  style={{
                    color: "#106ebe",
                    textDecoration: "underline",
                    textUnderlineOffset: 2,
                  }}
                  target="_blank"
                  rel="noreferrer"
                >
                  {children}
                </a>
              ),
              blockquote: ({ children }) => (
                <blockquote style={{
                  borderLeft: "3px solid var(--ink-4)",
                  paddingLeft: 16,
                  margin: "16px 0",
                  color: "var(--ink-3)",
                  fontStyle: "italic",
                }}>
                  {children}
                </blockquote>
              ),
              table: ({ children }) => (
                <div style={{ overflowX: "auto", margin: "16px 0" }}>
                  <table style={{
                    width: "100%",
                    borderCollapse: "collapse",
                    fontSize: 14,
                  }}>
                    {children}
                  </table>
                </div>
              ),
              thead: ({ children }) => (
                <thead style={{
                  background: "var(--bg-sub)",
                  borderBottom: "2px solid var(--line)",
                }}>
                  {children}
                </thead>
              ),
              th: ({ children }) => (
                <th style={{
                  padding: "10px 14px",
                  textAlign: "left",
                  fontWeight: 600,
                  color: "var(--ink)",
                  border: "1px solid var(--line)",
                }}>
                  {children}
                </th>
              ),
              td: ({ children }) => (
                <td style={{
                  padding: "10px 14px",
                  border: "1px solid var(--line)",
                  color: "var(--ink-2)",
                }}>
                  {children}
                </td>
              ),
              hr: () => (
                <hr style={{
                  border: "none",
                  borderTop: "1px solid var(--line)",
                  margin: "24px 0",
                }} />
              ),
              del: ({ children }) => (
                <del style={{ textDecoration: "line-through", color: "var(--ink-4)" }}>
                  {children}
                </del>
              ),
              input: ({ type, checked, disabled }) => {
                if (type === "checkbox") {
                  return (
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={disabled}
                      style={{ marginRight: 8 }}
                    />
                  );
                }
                return null;
              },
            }}
          >
            {display || ""}
          </ReactMarkdown>
          {isStreaming && <ThinkingIndicator />}
        </div>
      </div>
    </div>
  );
}

function ThinkingIndicator() {
  return (
    <div style={{
      display: "inline-flex",
      alignItems: "center",
      gap: 4,
      marginLeft: 8,
      marginTop: 8,
      padding: "6px 12px",
      background: "var(--bg-sub)",
      borderRadius: 12,
      fontSize: 12,
      color: "var(--ink-3)",
    }}>
      <span style={{ fontWeight: 500 }}>思考中</span>
      <span style={{ display: "flex", gap: 3 }}>
        <span style={{
          width: 5, height: 5, borderRadius: "50%", background: "var(--accent)",
          animation: "bounce 1.4s infinite ease-in-out both",
          animationDelay: "-0.32s",
        }} />
        <span style={{
          width: 5, height: 5, borderRadius: "50%", background: "var(--accent)",
          animation: "bounce 1.4s infinite ease-in-out both",
          animationDelay: "-0.16s",
        }} />
        <span style={{
          width: 5, height: 5, borderRadius: "50%", background: "var(--accent)",
          animation: "bounce 1.4s infinite ease-in-out both",
          animationDelay: "0s",
        }} />
      </span>
      <style>{`
        @keyframes bounce {
          0%, 80%, 100% { transform: scale(0); }
          40% { transform: scale(1); }
        }
      `}</style>
    </div>
  );
}
