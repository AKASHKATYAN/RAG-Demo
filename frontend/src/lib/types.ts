export type UserRole = "employee" | "manager" | "admin";

export interface AuthLoginResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  user: {
    id: string;
    email: string;
  };
}

export interface UserProfile {
  user_id: string;
  email: string;
  role: UserRole;
  department: string;
}

export interface AdminCreateUserPayload {
  email: string;
  password: string;
  full_name?: string;
  role: UserRole;
  department: string;
}

export interface AdminCreateUserResponse {
  user_id: string;
  email: string;
  full_name?: string;
  role: UserRole;
  department: string;
}

export interface Conversation {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface ConversationsListResponse {
  conversations: Conversation[];
}

export interface SourceCitation {
  id: number;
  filename: string;
  page_num: number | string;
  section_header: string;
  rerank_score: number | null;
  excerpt: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources: SourceCitation[];
  created_at: string;
  cached?: boolean;
  abstained?: boolean;
  top_score?: number;
  isError?: boolean;
}

export interface ConversationMessagesResponse {
  conversation: {
    id: string;
    title: string;
  };
  messages: ChatMessage[];
}

export interface DeleteConversationResponse {
  deleted: boolean;
  id: string;
}

export interface DocumentUploadResponse {
  [key: string]: unknown;
  filename?: string;
  message?: string;
}

export interface ChatRequestPayload {
  query: string;
  conversation_id?: string | null;
  top_k?: number;
}

export interface ChatDoneEvent {
  abstained: boolean;
  cached: boolean;
  conversation_id: string;
  top_score?: number;
  blocked_by_guardrail?: boolean;
}

export interface ChatStreamHandlers {
  onToken: (text: string) => void;
  onSources: (sources: SourceCitation[]) => void;
  onDone: (meta: ChatDoneEvent) => void;
  onError: (message: string) => void;
  signal?: AbortSignal;
}