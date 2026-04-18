import { BrowserRouter, Link, NavLink, Route, Routes } from "react-router-dom";
import Dashboard from "./pages/Dashboard";
import AgentsPage from "./pages/AgentsPage";
import TaskPage from "./pages/TaskPage";

function Sidebar() {
  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
      isActive
        ? "bg-zinc-200 text-zinc-900"
        : "text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100"
    }`;

  return (
    <aside className="w-52 flex-shrink-0 bg-[#f4f4f5] border-r border-zinc-200 flex flex-col">
      <div className="px-4 py-5 border-b border-zinc-200">
        <Link to="/" className="text-zinc-900 font-bold text-lg tracking-tight">
          Multi-Agent Hub
        </Link>
      </div>
      <nav className="p-3 flex flex-col gap-1">
        <NavLink to="/" end className={linkClass}>
          <span>📋</span> Tasks
        </NavLink>
        <NavLink to="/agents" className={linkClass}>
          <span>🤖</span> Agents
        </NavLink>
      </nav>
    </aside>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <div className="flex h-full">
        <Sidebar />
        <main className="flex-1 overflow-hidden bg-[#fafafa]">
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/agents" element={<AgentsPage />} />
            <Route path="/tasks/:id" element={<TaskPage />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  );
}
