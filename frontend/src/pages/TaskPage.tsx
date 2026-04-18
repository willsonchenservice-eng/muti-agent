import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import TaskPtyPanel from "../components/TaskPtyPanel";
import { completeTaskManual, getTask } from "../api";
import type { Message, TaskDetail, TaskStatus } from "../types";

const AGENT_LABELS: Record<string, string> = {
  claude_code: "Claude Code",
  hermes: "Hermes",
  ceo: "CEO",
};

const STATUS_BADGE: Record<TaskStatus, string> = {
  pending:        "text-zinc-400",
  running:        "text-orange-600",
  ready:          "text-zinc-500",
  completed:      "text-emerald-600",
  stopped:        "text-amber-600",
  failed:         "text-red-600",
  awaiting_user:  "text-violet-600",
};

type ConnState = "connecting" | "connected" | "disconnected";

interface StreamingMessage {
  id: string;
  role: "agent";
  content: string;
  streaming: boolean;
  rawContent?: string;
}

export default function TaskPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [task, setTask] = useState<TaskDetail | null>(null);
  const [messages, setMessages] = useState<(Message | StreamingMessage)[]>([]);
  const [generating, setGenerating] = useState(false);
  const [connState, setConnState] = useState<ConnState>("connecting");
  const [input, setInput] = useState("");
  const [showMeta, setShowMeta] = useState(
    () => localStorage.getItem("muti_show_meta") === "1",
  );

  const wsRef = useRef<WebSocket | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!id) return;
    getTask(id).then(setTask);
  }, [id]);

  // Auto-scroll to bottom on new messages
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    if (!id) return;
    setConnState("connecting");

    const ws = new WebSocket(`ws://localhost:8000/ws/tasks/${id}`);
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
        // A complete message (user or agent) added instantly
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
        // Streaming chunk for an agent message
        setMessages(prev => {
          const idx = prev.findIndex(m => m.id === msg.id);
          if (idx === -1) {
            // New streaming message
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
        // Mark streaming as complete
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

  const connDot = connState === "connecting" ? "bg-yellow-400 animate-pulse"
    : connState === "connected" ? (generating ? "bg-blue-400 animate-pulse" : "bg-green-400")
    : "bg-red-400";

  const connLabel = connState === "connecting" ? "连接中"
    : connState === "connected" ? (generating ? "生成中…" : "已连接")
    : "已断开";

  return (
    <div className="h-full flex flex-col bg-[#fafafa]">
      {/* ── Header ── */}
      <div className="flex-shrink-0 border-b border-zinc-200 px-5 py-3 flex items-center gap-3 bg-white">
        <button
          onClick={() => navigate("/")}
          className="text-zinc-500 hover:text-zinc-800 text-sm transition-colors"
        >
          ←
        </button>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-zinc-900 font-medium truncate">{task?.title ?? "…"}</h1>
            {task && (
              <span className="text-xs text-zinc-500 flex-shrink-0">
                {AGENT_LABELS[task.agent_type] ?? task.agent_type} · {task.agent_name}
              </span>
            )}
          </div>
          {task?.description && (
            <p className="text-xs text-zinc-500 mt-0.5 truncate">{task.description}</p>
          )}
        </div>
        <button
          type="button"
          onClick={handleManualComplete}
          className="text-xs px-2 py-1 rounded-lg border border-zinc-200 text-zinc-600 hover:bg-zinc-50 flex-shrink-0"
        >
          标记完成
        </button>
        <label className="flex items-center gap-1.5 text-xs text-zinc-500 cursor-pointer flex-shrink-0">
          <input
            type="checkbox"
            checked={showMeta}
            onChange={e => {
              const v = e.target.checked;
              setShowMeta(v);
              localStorage.setItem("muti_show_meta", v ? "1" : "0");
            }}
            className="rounded border-zinc-300"
          />
          显示协议 meta
        </label>
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <span className={`w-2 h-2 rounded-full ${connDot}`} />
          <span className="text-xs text-zinc-500">{connLabel}</span>
        </div>
      </div>

      <div className="flex-1 flex flex-col min-h-0">
        {/* ── Messages ── */}
        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-4">
          {messages.length === 0 && !generating && (
            <div className="flex items-center justify-center h-full text-zinc-500 text-sm">
              {connState === "connecting" ? "连接中…" : "等待对话开始…"}
            </div>
          )}

          {messages.map(msg => (
            <MessageBubble key={msg.id} msg={msg} showMeta={showMeta} />
          ))}

          {generating && !messages.find(m => (m as StreamingMessage).streaming) && (
            <div className="flex gap-3">
              <AgentAvatar />
              <div className="bg-white border border-zinc-200 rounded-2xl rounded-tl-sm px-4 py-3 shadow-sm">
                <ThinkingDots />
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* ── PTY (spec §5.3) ── */}
        {id && (
          <div
            className="flex-shrink-0 border-t border-zinc-200 bg-[#fafafa] flex flex-col overflow-hidden"
            style={{ height: "clamp(160px, 32vh, 360px)" }}
          >
            <div className="px-3 py-1.5 text-xs text-zinc-500 border-b border-zinc-100 flex justify-between items-center gap-2 bg-white">
              <span className="font-medium text-zinc-600">Shell</span>
              <span className="font-mono text-zinc-400 truncate" title={task?.working_dir}>
                {task?.working_dir ?? "…"}
              </span>
            </div>
            <div className="flex-1 min-h-0 p-2 overflow-hidden">
              <TaskPtyPanel taskId={id} />
            </div>
          </div>
        )}
      </div>

      {/* ── Input ── */}
      <div className="flex-shrink-0 border-t border-zinc-200 bg-white px-4 py-3">
        <div className="flex items-end gap-3">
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
            className="flex-1 bg-white border border-zinc-200 focus:ring-2 focus:ring-orange-200 focus:border-[#c15f3c] rounded-xl
                       px-4 py-2.5 text-sm text-zinc-900 placeholder-zinc-400 resize-none
                       focus:outline-none disabled:opacity-40 transition-colors"
            style={{ maxHeight: "160px", overflowY: "auto" }}
            autoFocus
          />
          <button
            onClick={sendMessage}
            disabled={!input.trim() || connState !== "connected" || generating}
            className="flex-shrink-0 px-4 py-2.5 bg-[#c15f3c] hover:bg-[#a85032]
                       disabled:opacity-40 text-white text-sm font-medium rounded-xl
                       transition-colors"
          >
            发送
          </button>
        </div>
      </div>
    </div>
  );
}

function AgentAvatar() {
  return (
    <div className="w-7 h-7 rounded-full bg-orange-100 border border-orange-200 flex items-center justify-center flex-shrink-0 mt-0.5">
      <span className="text-xs">🤖</span>
    </div>
  );
}

function UserAvatar() {
  return (
    <div className="w-7 h-7 rounded-full bg-zinc-200 flex items-center justify-center flex-shrink-0 mt-0.5">
      <span className="text-xs">👤</span>
    </div>
  );
}

function ThinkingDots() {
  return (
    <div className="flex gap-1 items-center py-1">
      {[0, 1, 2].map(i => (
        <span
          key={i}
          className="w-1.5 h-1.5 rounded-full bg-zinc-400 animate-bounce"
          style={{ animationDelay: `${i * 150}ms` }}
        />
      ))}
    </div>
  );
}

function MessageBubble({ msg, showMeta }: { msg: Message | StreamingMessage; showMeta: boolean }) {
  const isUser = msg.role === "user";
  const isStreaming = "streaming" in msg && msg.streaming;
  const raw = "rawContent" in msg ? msg.rawContent : undefined;
  const display = !isUser && showMeta && raw ? raw : msg.content;

  // Format agent content: preserve line breaks, basic code blocks
  const renderContent = (content: string) => {
    if (!content) return null;
    return content.split("\n").map((line, i) => (
      <span key={i}>
        {line}
        {i < content.split("\n").length - 1 && <br />}
      </span>
    ));
  };

  if (isUser) {
    return (
      <div className="flex gap-3 justify-end">
        <div className="max-w-[75%] bg-[#c15f3c] text-white rounded-2xl rounded-tr-sm px-4 py-2.5 text-sm leading-relaxed">
          {renderContent(msg.content)}
        </div>
        <UserAvatar />
      </div>
    );
  }

  return (
    <div className="flex gap-3">
      <AgentAvatar />
      <div className="max-w-[85%] bg-white border border-zinc-200 text-zinc-800 rounded-2xl rounded-tl-sm px-4 py-3 text-sm leading-relaxed shadow-sm">
        {renderContent(display)}
        {isStreaming && (
          <span className="inline-block w-0.5 h-4 bg-orange-400 animate-pulse ml-0.5 align-middle" />
        )}
      </div>
    </div>
  );
}
