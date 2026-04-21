import React, { useEffect, useState } from "react";
import { Sidebar } from "./components/Sidebar";
import { Topbar } from "./components/Topbar";
import { Tweaks, type TweaksConfig } from "./components/Tweaks";
import Dashboard from "./pages/Dashboard";
import AgentsPage from "./pages/AgentsPage";
import TaskPage from "./pages/TaskPage";
import CeoDeskPage from "./pages/CeoDeskPage";
import { getAgents, getTasks } from "./api";

type Route = "dashboard" | "new" | "tasks" | "market" | "settings" | "ceo" | `task:${string}`;

const ROUTE_LABELS: Partial<Record<string, [string, string]>> = {
  dashboard: ["工作台", "总览"],
  new: ["工作台", "新建任务"],
  tasks: ["工作台", "任务列表"],
  market: ["Agents", "市场"],
  settings: ["系统", "设置"],
};

export default function App() {
  const [route, setRoute] = useState<Route>("dashboard");
  const [taskCount, setTaskCount] = useState(0);
  const [agentCount, setAgentCount] = useState(0);
  const [tweaks, setTweaks] = useState<TweaksConfig>(() => {
    try {
      const saved = localStorage.getItem("orchestra.tweaks");
      if (saved) return JSON.parse(saved);
    } catch { }
    return { theme: "light", tone: "neutral", accent: "blue", density: "default" };
  });
  const [tweaksOpen, setTweaksOpen] = useState(false);

  // Persist tweaks
  useEffect(() => {
    localStorage.setItem("orchestra.tweaks", JSON.stringify(tweaks));
  }, [tweaks]);

  // Apply tweaks on mount
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", tweaks.theme === "dark" ? "dark" : "light");
    document.documentElement.setAttribute("data-tone", tweaks.tone);
    const accents = {
      blue: { a: "oklch(0.62 0.18 255)" },
      violet: { a: "oklch(0.58 0.18 300)" },
      green: { a: "oklch(0.60 0.14 155)" },
      amber: { a: "oklch(0.70 0.17 55)" },
    };
    document.documentElement.style.setProperty("--accent", (accents as any)[tweaks.accent]?.a || accents.blue.a);
  }, []);

  // Load counts
  useEffect(() => {
    Promise.all([getTasks(), getAgents()])
      .then(([tasks, agents]) => {
        setTaskCount(tasks.length);
        setAgentCount(agents.length);
      })
      .catch(console.error);
  }, [route]);

  let breadcrumb: [string, string] = ["工作台", route];
  if (route.startsWith("task:")) {
    breadcrumb = ["任务详情", "执行中"];
  } else if (route === "ceo") {
    breadcrumb = ["CEO", "工作台"];
  } else if (ROUTE_LABELS[route as keyof typeof ROUTE_LABELS]) {
    breadcrumb = ROUTE_LABELS[route as keyof typeof ROUTE_LABELS]!;
  }

  const handleGoto = (r: string) => {
    if (r.startsWith("task:")) {
      const taskId = r.slice(5);
      setRoute(`task:${taskId}` as Route);
    } else {
      setRoute(r as Route);
    }
  };

  const renderPage = () => {
    if (route.startsWith("task:")) {
      const taskId = route.slice(5);
      return <TaskPage id={taskId} goto={handleGoto} />;
    }

    switch (route) {
      case "dashboard":
      case "tasks":
      case "new":
        return <Dashboard goto={handleGoto} />;
      case "market":
        return <AgentsPage />;
      case "ceo":
        return <CeoDeskPage goto={handleGoto} />;
      case "settings":
        return <SettingsPage />;
      default:
        return <Dashboard goto={handleGoto} />;
    }
  };

  return (
    <div className="app" data-density={tweaks.density === "default" ? "" : tweaks.density} data-variant="cards">
      <Sidebar route={route} setRoute={setRoute} taskCount={taskCount} agentCount={agentCount} />
      <div className="main">
        <Topbar breadcrumb={breadcrumb} onTweaksClick={() => setTweaksOpen(true)} />
        {renderPage()}
      </div>
      <Tweaks
        open={tweaksOpen}
        value={tweaks}
        onChange={setTweaks}
        onClose={() => setTweaksOpen(false)}
      />
    </div>
  );
}

function SettingsPage() {
  const [backendUrl, setBackendUrl] = useState(
    () => localStorage.getItem("muti_backend_url") || ""
  );
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    const normalizedUrl = backendUrl.trim().replace(/\/$/, "");
    localStorage.setItem("muti_backend_url", normalizedUrl ? `${normalizedUrl}/api` : "");
    setTimeout(() => {
      setSaving(false);
      // Reload to apply new settings
      window.location.reload();
    }, 500);
  };

  return (
    <div className="page">
      <div className="page-head">
        <h1>设置</h1>
      </div>
      <div className="set-grid">
        <div style={{ padding: "0 10px" }}>
          <button className="item active" style={{ display: "block", width: "100%", textAlign: "left", padding: "6px 10px", borderRadius: 6 }}>
            通用
          </button>
        </div>
        <div>
          <div className="setgroup">
            <h3>外观</h3>
            <div className="desc">界面主题、字体与密度设置</div>
            <div className="setrow">
              <div>
                <div className="title">亮色 / 暗色模式</div>
                <div className="sub">根据系统偏好自动切换</div>
              </div>
              <div className="toggle on" />
            </div>
            <div className="setrow">
              <div>
                <div className="title">紧凑模式</div>
                <div className="sub">减少内边距，显示更多内容</div>
              </div>
              <div className="toggle" />
            </div>
          </div>

          <div className="setgroup">
            <h3>后端配置</h3>
            <div className="desc">内网穿透后，在此填入 ngrok/frp 公网地址</div>
            <div className="setrow">
              <div style={{ flex: 1 }}>
                <div className="title">API 地址</div>
                <div className="sub">例如：https://abc123.ngrok.io</div>
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <input
                  type="text"
                  value={backendUrl}
                  onChange={(e) => setBackendUrl(e.target.value)}
                  placeholder="http://localhost:8000"
                  style={{
                    width: 280,
                    padding: "8px 12px",
                    border: "1px solid var(--line)",
                    borderRadius: 6,
                    fontSize: 13,
                    fontFamily: "var(--font-mono)",
                    background: "var(--bg)",
                    color: "var(--ink)",
                  }}
                />
                <button
                  className="btn primary"
                  onClick={handleSave}
                  disabled={saving}
                  style={{ padding: "8px 16px", fontSize: 13 }}
                >
                  {saving ? "保存中..." : "保存"}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
