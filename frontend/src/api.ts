import type { Agent, OrchestrationChild, Task, TaskDetail } from "./types";

// Backend URL - support dynamic config for GitHub Pages deployment
const getBackendUrl = (): string => {
  const stored = localStorage.getItem("muti_backend_url");
  if (stored) return stored;
  // Default: use relative path for local dev, fallback to localhost for Pages
  return window.location.hostname === "localhost" ? "/api" : "http://localhost:8000/api";
};

export const setBackendUrl = (url: string): void => {
  localStorage.setItem("muti_backend_url", url);
};

export const getBackendUrlForDisplay = (): string => {
  return getBackendUrl().replace("/api", "");
};

// Normalize base URL - ensure no trailing slash
const BASE = getBackendUrl().replace(/\/$/, "");

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(BASE + path, {
    headers: { "Content-Type": "application/json" },
    ...init,
  });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  return res.json();
}

// Agents
export const getAgents = () => req<Agent[]>("/agents");
export const createAgent = (data: Partial<Agent>) =>
  req<{ id: string }>("/agents", { method: "POST", body: JSON.stringify(data) });
export const updateAgent = (id: string, data: Partial<Agent>) =>
  req("/agents/" + id, { method: "PUT", body: JSON.stringify(data) });
export const deleteAgent = (id: string) =>
  req("/agents/" + id, { method: "DELETE" });

// Tasks
export const getTasks = () => req<Task[]>("/tasks");
export const getTask = (id: string) => req<TaskDetail>("/tasks/" + id);
export const createTask = (data: { title: string; description: string; agent_id: string }) =>
  req<{ id: string }>("/tasks", { method: "POST", body: JSON.stringify(data) });
export const deleteTask = (id: string) =>
  req("/tasks/" + id, { method: "DELETE" });
export const completeTaskManual = (id: string, summary?: string) =>
  req<{ ok: boolean }>("/tasks/" + id + "/manual-complete", {
    method: "POST",
    body: JSON.stringify({ summary: summary ?? "" }),
  });

export const getOrchestration = (id: string) =>
  req<{ children: OrchestrationChild[] }>("/tasks/" + id + "/orchestration");

export const ceoReview = (id: string) =>
  req<{ ok: boolean }>("/tasks/" + id + "/ceo-review", { method: "POST" });
export const stopTask = (id: string) =>
  req("/tasks/" + id + "/stop", { method: "POST" });
export const restartTask = (id: string) =>
  req("/tasks/" + id + "/restart", { method: "POST" });
