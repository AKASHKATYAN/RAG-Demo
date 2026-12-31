import type {
  AdminCreateUserPayload,
  AdminCreateUserResponse,
  AuthLoginResponse,
  ChatDoneEvent,
  ChatRequestPayload,
  ChatStreamHandlers,
  Conversation,
  ConversationMessagesResponse,
  ConversationsListResponse,
  DeleteConversationResponse,
  DocumentUploadResponse,
  SourceCitation,
  UserProfile,
} from "./types";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, "") ||
  "http://127.0.0.1:8000";

const TOKEN_STORAGE_KEY = "policy_copilot_access_token";

export function getAccessToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setAccessToken(token: string): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
}

export function clearAccessToken(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(TOKEN_STORAGE_KEY);
}

function redirectToLogin(): void {
  clearAccessToken();
  if (typeof window !== "undefined" && window.location.pathname !== "/login") {
    window.location.href = "/login";
  }
}

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function parseErrorMessage(res: Response): Promise<string> {
  const fallback = `Request failed (${res.status})`;
  try {
    const text = await res.text();
    if (!text) return fallback;
    const json = JSON.parse(text) as { detail?: unknown; message?: unknown };
    if (typeof json.detail === "string") return json.detail;
    if (Array.isArray(json.detail)) {
      const first = json.detail[0] as { msg?: string } | undefined;
      if (first?.msg) return first.msg;
      return JSON.stringify(json.detail);
    }
    if (typeof json.message === "string") return json.message;
    return text;
  } catch {
    return fallback;
  }
}

interface RequestOptions extends Omit<RequestInit, "headers"> {
  headers?: Record<string, string>;
  auth?: boolean;
}

export async function apiFetch<T>(
  path: string,
  options: RequestOptions = {}
): Promise<T> {
  const { auth = true, headers = {}, body, ...rest } = options;

  const finalHeaders: Record<string, string> = { ...headers };
  const isFormData =
    typeof FormData !== "undefined" && body instanceof FormData;

  if (!isFormData && body !== undefined && !finalHeaders["Content-Type"]) {
    finalHeaders["Content-Type"] = "application/json";
  }

  if (auth) {
    const token = getAccessToken();
    if (!token) {
      redirectToLogin();
      throw new ApiError("Authentication required.", 401);
    }
    finalHeaders["Authorization"] = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...rest,
    headers: finalHeaders,
    body,
  });

  if (res.status === 401 && auth) {
    const message = await parseErrorMessage(res);
    redirectToLogin();
    throw new ApiError(message, 401);
  }

  if (!res.ok) {
    const message = await parseErrorMessage(res);
    throw new ApiError(message, res.status);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  return (await res.json()) as T;
}

export async function login(
  email: string,
  password: string
): Promise<AuthLoginResponse> {
  const data = await apiFetch<AuthLoginResponse>("/api/v1/auth/login", {
    method: "POST",
    auth: false,
    body: JSON.stringify({ email, password }),
  });
  setAccessToken(data.access_token);
  return data;
}

export async function getMe(): Promise<UserProfile> {
  return apiFetch<UserProfile>("/api/v1/auth/me", { method: "GET" });
}

export async function logout(): Promise<void> {
  try {
    await apiFetch<{ message?: string }>("/api/v1/auth/logout", {
      method: "POST",
    });
  } catch {
    // Always clear token locally even if the logout endpoint fails
  } finally {
    clearAccessToken();
  }
}

export async function adminCreateUser(
  payload: AdminCreateUserPayload
): Promise<AdminCreateUserResponse> {
  return apiFetch<AdminCreateUserResponse>("/api/v1/auth/users", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function listConversations(): Promise<Conversation[]> {
  const data = await apiFetch<ConversationsListResponse>(
    "/api/v1/conversations",
    { method: "GET" }
  );
  return data.conversations ?? [];
}

export async function getConversationMessages(
  conversationId: string
): Promise<ConversationMessagesResponse> {
  return apiFetch<ConversationMessagesResponse>(
    `/api/v1/conversations/${encodeURIComponent(conversationId)}/messages`,
    { method: "GET" }
  );
}

export async function deleteConversation(
  conversationId: string
): Promise<DeleteConversationResponse> {
  return apiFetch<DeleteConversationResponse>(
    `/api/v1/conversations/${encodeURIComponent(conversationId)}`,
    { method: "DELETE" }
  );
}

export async function uploadPolicyDocument(
  file: File,
  department: string,
  accessLevel: string
): Promise<DocumentUploadResponse> {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("department", department);
  formData.append("access_level", accessLevel.trim().toLowerCase());

  return apiFetch<DocumentUploadResponse>("/api/v1/documents/upload", {
    method: "POST",
    body: formData,
  });
}

interface ParsedSseEvent {
  event: string;
  data: string;
}

function parseSseBlock(rawBlock: string): ParsedSseEvent | null {
  const lines = rawBlock.split("\n");
  let event = "message";
  const dataLines: string[] = [];

  for (const line of lines) {
    if (!line || line.startsWith(":")) continue;

    if (line.startsWith("event:")) {
      event = line.slice(6).trim();
    } else if (line.startsWith("data:")) {
      dataLines.push(line.slice(5).trimStart());
    }
  }

  if (dataLines.length === 0) return null;
  return { event, data: dataLines.join("\n") };
}

export async function streamChat(
  payload: ChatRequestPayload,
  handlers: ChatStreamHandlers
): Promise<void> {
  const token = getAccessToken();
  if (!token) {
    redirectToLogin();
    handlers.onError("Authentication required.");
    return;
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}/api/v1/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "text/event-stream",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
      signal: handlers.signal,
    });
  } catch (err) {
    if ((err as Error).name === "AbortError") return;
    handlers.onError(
      err instanceof Error ? err.message : "Network error while contacting server."
    );
    return;
  }

  if (res.status === 401) {
    const message = await parseErrorMessage(res);
    redirectToLogin();
    handlers.onError(message);
    return;
  }

  if (!res.ok) {
    const message = await parseErrorMessage(res);
    handlers.onError(message);
    return;
  }

  if (!res.body) {
    handlers.onError("Streaming response body is unavailable.");
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let receivedDone = false;

  const dispatchEvent = (evt: ParsedSseEvent) => {
    try {
      if (evt.event === "token") {
        const parsed = JSON.parse(evt.data) as { text?: string };
        if (typeof parsed.text === "string") {
          handlers.onToken(parsed.text);
        }
      } else if (evt.event === "sources") {
        const parsed = JSON.parse(evt.data) as SourceCitation[];
        if (Array.isArray(parsed)) {
          handlers.onSources(parsed);
        }
      } else if (evt.event === "done") {
        receivedDone = true;
        const parsed = JSON.parse(evt.data) as ChatDoneEvent;
        handlers.onDone(parsed);
      } else if (evt.event === "error") {
        const parsed = JSON.parse(evt.data) as { message?: string };
        receivedDone = true;
        handlers.onError(parsed.message || "Generation failed.");
      }
    } catch {
      if (evt.event === "error") {
        receivedDone = true;
        handlers.onError(evt.data || "Generation failed.");
      }
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      buffer = buffer.replace(/\r\n/g, "\n").replace(/\r/g, "\n");

      let boundaryIndex = buffer.indexOf("\n\n");
      while (boundaryIndex !== -1) {
        const rawBlock = buffer.slice(0, boundaryIndex);
        buffer = buffer.slice(boundaryIndex + 2);

        const parsed = parseSseBlock(rawBlock);
        if (parsed) dispatchEvent(parsed);

        boundaryIndex = buffer.indexOf("\n\n");
      }
    }

    buffer += decoder.decode();
    buffer = buffer.replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
    if (buffer) {
      const parsed = parseSseBlock(buffer);
      if (parsed) dispatchEvent(parsed);
    }

    if (!receivedDone && !handlers.signal?.aborted) {
      handlers.onDone({
        abstained: false,
        cached: false,
        conversation_id: payload.conversation_id ?? "",
      });
    }
  } catch (err) {
    if ((err as Error).name === "AbortError") return;
    if (!receivedDone) {
      handlers.onError(
        err instanceof Error ? err.message : "Stream connection interrupted."
      );
    }
  } finally {
    reader.releaseLock();
  }
}