import { IconCrown, IconDashboard, IconArchive, IconGrid, IconSettings, IconChevronDown } from "./icons";

export type Route = "dashboard" | "new" | "tasks" | "market" | "settings" | "ceo" | `task:${string}`;

interface SidebarProps {
  route: string;
  setRoute: (r: Route) => void;
  taskCount?: number;
  agentCount?: number;
}

export function Sidebar({ route, setRoute, taskCount = 0, agentCount = 0 }: SidebarProps) {
  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="logo">OR</div>
        <span>Orchestra</span>
        <IconChevronDown className="icn" />
      </div>

      <nav className="nav">
        <div className="group">
          <div className="label">CEO</div>
          <button
            className={`item ${route.startsWith("task:") || route === "ceo" ? "active" : ""}`}
            onClick={() => setRoute("ceo")}
          >
            <IconCrown />
            <span>CEO 工作台</span>
          </button>
        </div>

        <div className="group">
          <div className="label">工作台</div>

          <button
            className={`item ${route === "dashboard" ? "active" : ""}`}
            onClick={() => setRoute("dashboard")}
          >
            <IconDashboard className="icn" />
            <span>总览</span>
          </button>

          <button
            className={`item ${route === "new" ? "active" : ""}`}
            onClick={() => setRoute("new")}
          >
            <span className="icn">+</span>
            <span>新建任务</span>
          </button>

          <button
            className={`item ${route === "tasks" ? "active" : ""}`}
            onClick={() => setRoute("tasks")}
          >
            <IconArchive className="icn" />
            <span>任务列表</span>
            {taskCount > 0 && <span className="count">{taskCount}</span>}
          </button>
        </div>

        <div className="group">
          <div className="label">Agents</div>

          <button
            className={`item ${route === "market" ? "active" : ""}`}
            onClick={() => setRoute("market")}
          >
            <IconGrid className="icn" />
            <span>Agent 市场</span>
            {agentCount > 0 && <span className="count">{agentCount}</span>}
          </button>
        </div>

        <div className="group">
          <div className="label">系统</div>

          <button
            className={`item ${route === "settings" ? "active" : ""}`}
            onClick={() => setRoute("settings")}
          >
            <IconSettings className="icn" />
            <span>设置</span>
          </button>
        </div>
      </nav>

      <div className="workspace">
        <div className="avatar">U</div>
        <div className="who">
          <b>User · 个人工作区</b>
          <span>{agentCount} 个 agent 在线</span>
        </div>
      </div>
    </aside>
  );
}
