export type AgentType = "claude_code" | "hermes" | "ceo";

export interface Agent {
  id: string;
  name: string;
  type: AgentType;
  working_dir: string;
  extra_args: string;
  persona_path: string;
  created_at: string;
}

export type TaskStatus =
  | "pending"
  | "running"
  | "ready"
  | "completed"
  | "stopped"
  | "failed"
  | "awaiting_user";

export interface Task {
  id: string;
  title: string;
  description: string;
  agent_id: string;
  agent_name: string;
  agent_type: AgentType;
  status: TaskStatus;
  created_at: string;
  updated_at: string;
  last_summary?: string | null;
}

/** Child task created by CEO dispatch (parent_task_id → CEO task). */
export interface OrchestrationChild {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  last_summary?: string | null;
  updated_at: string;
  created_at: string;
  agent_name: string;
  agent_type: AgentType;
  /** Stripped last agent reply excerpt for quick scan. */
  result_excerpt?: string | null;
}

export interface TaskDetail extends Task {
  working_dir: string;
  extra_args: string;
  output_log: string;
  messages: Message[];
  orchestration_children?: OrchestrationChild[];
}

export interface Message {
  id: string;
  task_id: string;
  role: "user" | "agent";
  content: string;
  timestamp: string;
  /** Full agent reply including MUTI_TASK_META (when backend provides it). */
  rawContent?: string;
}
