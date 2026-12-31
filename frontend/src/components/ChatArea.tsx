"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  AlertTriangle,
  ArrowUp,
  Calendar,
  Check,
  Copy,
  FileText,
  Lock,
  Menu,
  PanelRight,
  Plane,
  ThumbsDown,
  ThumbsUp,
  Zap,
} from "lucide-react";
import type { ChatMessage, SourceCitation, UserProfile } from "@/lib/types";

interface ChatAreaProps {
  user: UserProfile;
  conversationTitle: string | null;
  messages: ChatMessage[];
  isStreaming: boolean;
  isDrawerOpen: boolean;
  onToggleDrawer: () => void;
  onCitationClick: (
    filename: string,
    page: string,
    messageSources: SourceCitation[]
  ) => void;
  onSendMessage: (query: string) => void;
  onOpenMobileSidebar: () => void;
}

const SUGGESTED_PROMPTS = [
  {
    id: "leave",
    title: "Leave",
    prompt: "How much parental leave am I entitled to?",
    icon: Calendar,
  },
  {
    id: "travel",
    title: "Travel",
    prompt: "What is the hotel limit for business trips?",
    icon: Plane,
  },
  {
    id: "security",
    title: "IT security",
    prompt: "Can I use a personal laptop for work?",
    icon: Lock,
  },
] as const;

function getGreetingPrefix(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function getDisplayNameFromEmail(email: string): string {
  const local = (email || "").split("@")[0] || "there";
  const cleaned = local.replace(/[._-]+/g, " ").trim();
  if (!cleaned) return "there";
  return cleaned
    .split(" ")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

/**
 * Lightweight remark plugin that converts `[Doc: FILENAME, Page X]`
 * into a custom `citationPill` MDAST node, skipping `code` and `inlineCode`.
 */
const CITATION_REGEX = /\[Doc:\s*([^,\]]+?),\s*Page\s*([^\]]+?)\]/g;

interface MdastNode {
  type: string;
  value?: string;
  children?: MdastNode[];
  data?: {
    hName?: string;
    hProperties?: Record<string, string>;
  };
}

function remarkCitations() {
  return (tree: MdastNode) => {
    const walk = (node: MdastNode) => {
      if (!node.children || node.type === "code" || node.type === "inlineCode") {
        return;
      }

      const nextChildren: MdastNode[] = [];
      let changed = false;

      for (const child of node.children) {
        if (child.type === "text" && typeof child.value === "string") {
          const text = child.value;
          CITATION_REGEX.lastIndex = 0;
          let lastIndex = 0;
          let match: RegExpExecArray | null;
          let matchedAny = false;

          while ((match = CITATION_REGEX.exec(text)) !== null) {
            matchedAny = true;
            if (match.index > lastIndex) {
              nextChildren.push({
                type: "text",
                value: text.slice(lastIndex, match.index),
              });
            }

            const filename = match[1].trim();
            const page = match[2].trim();

            nextChildren.push({
              type: "citationPill",
              data: {
                hName: "citation-pill",
                hProperties: {
                  "data-filename": filename,
                  "data-page": page,
                },
              },
              children: [],
            });

            lastIndex = match.index + match[0].length;
          }

          if (matchedAny) {
            changed = true;
            if (lastIndex < text.length) {
              nextChildren.push({
                type: "text",
                value: text.slice(lastIndex),
              });
            }
          } else {
            nextChildren.push(child);
          }
        } else {
          walk(child);
          nextChildren.push(child);
        }
      }

      if (changed) {
        node.children = nextChildren;
      }
    };

    walk(tree);
  };
}

function AssistantMarkdown({
  content,
  sources,
  onCitationClick,
}: {
  content: string;
  sources: SourceCitation[];
  onCitationClick: (
    filename: string,
    page: string,
    messageSources: SourceCitation[]
  ) => void;
}) {
  return (
    <div className="font-serif text-[15.5px] leading-[1.75] text-text/95">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkCitations]}
        components={{
          p: ({ children }) => <p className="mb-3 last:mb-0">{children}</p>,
          strong: ({ children }) => (
            <strong className="font-semibold text-text">{children}</strong>
          ),
          ul: ({ children }) => (
            <ul className="my-2.5 ml-5 list-disc space-y-1.5">{children}</ul>
          ),
          ol: ({ children }) => (
            <ol className="my-2.5 ml-5 list-decimal space-y-1.5">{children}</ol>
          ),
          li: ({ children }) => <li className="pl-0.5">{children}</li>,
          table: ({ children }) => (
            <div className="my-4 overflow-x-auto rounded-[10px] border border-border bg-card/50">
              <table className="w-full border-collapse text-left font-sans text-[13px] leading-[1.45]">
                {children}
              </table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="border-b border-border bg-card text-text">
              {children}
            </thead>
          ),
          th: ({ children }) => (
            <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="border-t border-border/60 px-3.5 py-2.5 text-text/90">
              {children}
            </td>
          ),
          code: ({ className, children, ...props }) => {
            const isBlock = Boolean(className?.includes("language-"));
            if (isBlock) {
              return (
                <code
                  className="block my-3 overflow-x-auto rounded-[10px] bg-card border border-border p-3.5 font-mono text-[12.5px] leading-[1.55] text-text"
                  {...props}
                >
                  {children}
                </code>
              );
            }
            return (
              <code
                className="rounded-[5px] bg-card border border-border px-1.5 py-[1px] font-mono text-[12.5px] text-text"
                {...props}
              >
                {children}
              </code>
            );
          },
          // @ts-expect-error custom hast element produced by remarkCitations
          "citation-pill": (props: {
            "data-filename"?: string;
            "data-page"?: string;
          }) => {
            const filename = props["data-filename"] || "Policy";
            const page = props["data-page"] || "?";
            return (
              <button
                type="button"
                onClick={() => onCitationClick(filename, page, sources)}
                className="inline-flex items-center gap-1 mx-1 align-baseline rounded-[6px] bg-accent/15 border border-accent/30 px-1.5 py-[1px] font-sans text-[11.5px] font-medium text-accent hover:bg-accent/25 transition-colors cursor-pointer"
                title={`View ${filename}, page ${page}`}
              >
                <FileText className="h-3 w-3 shrink-0" strokeWidth={2} />
                <span>
                  {filename} · p.{page}
                </span>
              </button>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}

export default function ChatArea({
  user,
  conversationTitle,
  messages,
  isStreaming,
  isDrawerOpen,
  onToggleDrawer,
  onCitationClick,
  onSendMessage,
  onOpenMobileSidebar,
}: ChatAreaProps) {
  const [input, setInput] = useState("");
  const [feedbackMap, setFeedbackMap] = useState<
    Record<string, "up" | "down" | null>
  >({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef(true);

  const greeting = useMemo(() => {
    const prefix = getGreetingPrefix();
    const name = getDisplayNameFromEmail(user.email);
    return `${prefix}, ${name}`;
  }, [user.email]);

  // Auto-grow textarea up to 180px
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [input]);

  // Track whether user is near the bottom before auto-scrolling
  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    isNearBottomRef.current = distanceFromBottom < 120;
  };

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el || !isNearBottomRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [messages]);

  const handleSubmit = () => {
    const trimmed = input.trim();
    if (!trimmed || isStreaming) return;
    isNearBottomRef.current = true;
    onSendMessage(trimmed);
    setInput("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) {
      return;
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleCopy = async (messageId: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedId(messageId);
      setTimeout(() => {
        setCopiedId((prev) => (prev === messageId ? null : prev));
      }, 1500);
    } catch {
      // Clipboard API unavailable
    }
  };

  const toggleFeedback = (messageId: string, value: "up" | "down") => {
    setFeedbackMap((prev) => ({
      ...prev,
      [messageId]: prev[messageId] === value ? null : value,
    }));
  };

  const renderComposer = (placeholder: string) => (
    <div className="w-full rounded-[20px] bg-card border border-border px-4 pt-3.5 pb-3 shadow-[var(--shadow-composer)] focus-within:border-muted/60 transition-colors">
      <textarea
        ref={textareaRef}
        rows={1}
        value={input}
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={handleKeyDown}
        disabled={isStreaming}
        placeholder={placeholder}
        className="w-full resize-none bg-transparent text-[14.5px] leading-[1.55] text-text placeholder:text-muted/80 outline-none max-h-[180px] overflow-y-auto disabled:opacity-60"
      />
      <div className="mt-2 flex items-center justify-between gap-3">
        <span className="text-[11.5px] text-muted">
          Enter to send · Shift+Enter for a new line
        </span>
        <button
          type="button"
          onClick={handleSubmit}
          disabled={isStreaming || !input.trim()}
          aria-label="Send message"
          className="h-8 w-8 shrink-0 rounded-[9px] bg-accent text-on-accent flex items-center justify-center transition-opacity hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          <ArrowUp className="h-4 w-4" strokeWidth={2.2} />
        </button>
      </div>
    </div>
  );

  return (
    <section className="flex flex-1 flex-col min-w-0 h-full bg-bg">
      {/* Top header */}
      {messages.length > 0 ? (
        <header className="flex items-center justify-between gap-3 px-4 sm:px-6 h-14 border-b border-border/80 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onOpenMobileSidebar}
              aria-label="Open menu"
              className="md:hidden p-1.5 rounded-[8px] text-muted hover:text-text hover:bg-card transition-colors"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="text-[14px] font-medium text-text truncate">
              {conversationTitle || "New Chat"}
            </h1>
          </div>

          <button
            type="button"
            onClick={onToggleDrawer}
            aria-label={isDrawerOpen ? "Hide sources" : "Show sources"}
            title={isDrawerOpen ? "Hide sources" : "Show sources"}
            className={`p-1.5 rounded-[8px] transition-colors cursor-pointer ${
              isDrawerOpen
                ? "text-text bg-card"
                : "text-muted hover:text-text hover:bg-card"
            }`}
          >
            <PanelRight className="h-4 w-4" strokeWidth={1.9} />
          </button>
        </header>
      ) : (
        <header className="flex md:hidden items-center gap-3 px-4 h-14 border-b border-border shrink-0">
          <button
            type="button"
            onClick={onOpenMobileSidebar}
            aria-label="Open menu"
            className="p-1.5 rounded-[8px] text-muted hover:text-text hover:bg-card transition-colors"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="font-serif text-[17px] font-medium text-text">
            Policy Copilot
          </span>
        </header>
      )}

      {/* Empty State */}
      {messages.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center px-5 py-10 overflow-y-auto">
          <div className="w-full max-w-[720px] flex flex-col items-center">
            <h1 className="font-serif text-[32px] sm:text-[36px] leading-[1.2] font-medium tracking-[-0.015em] text-text text-center">
              {greeting}
            </h1>
            <p className="mt-2.5 text-[14px] text-muted text-center">
              Ask about company policy. Every answer cites its source.
            </p>

            <div className="mt-8 w-full">
              {renderComposer("What would you like to know?")}
            </div>

            <div className="mt-4 w-full grid grid-cols-1 sm:grid-cols-3 gap-3">
              {SUGGESTED_PROMPTS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSendMessage(item.prompt)}
                    disabled={isStreaming}
                    className="group text-left rounded-[14px] bg-card border border-border p-4 hover:bg-user-bubble hover:border-muted/50 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    <Icon
                      className="h-4 w-4 text-accent mb-3"
                      strokeWidth={1.9}
                    />
                    <p className="text-[13.5px] font-semibold text-text">
                      {item.title}
                    </p>
                    <p className="mt-1 text-[12.5px] leading-[1.45] text-muted">
                      {item.prompt}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        /* Active Chat */
        <div className="flex flex-1 flex-col overflow-hidden">
          <div
            ref={scrollContainerRef}
            onScroll={handleScroll}
            className="flex-1 overflow-y-auto px-5 py-6"
          >
            <div className="mx-auto w-full max-w-[720px] space-y-6">
              {messages.map((msg, idx) => {
                const isLast = idx === messages.length - 1;

                if (msg.role === "user") {
                  return (
                    <div key={msg.id} className="flex justify-end">
                      <div className="max-w-[82%] rounded-[14px] bg-user-bubble px-4 py-2.5 text-[14px] leading-[1.55] text-text whitespace-pre-wrap">
                        {msg.content}
                      </div>
                    </div>
                  );
                }

                // Assistant error state
                if (msg.isError) {
                  return (
                    <div
                      key={msg.id}
                      role="alert"
                      className="rounded-[12px] bg-warning-bg border border-warning-border px-4 py-3 text-[13.5px] text-warning-text flex items-start gap-2.5"
                    >
                      <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                      <span>{msg.content}</span>
                    </div>
                  );
                }

                // Abstained callout
                if (msg.abstained) {
                  return (
                    <div
                      key={msg.id}
                      className="rounded-[12px] bg-warning-bg border border-warning-border px-4 py-3.5 flex items-start gap-3"
                    >
                      <AlertTriangle className="h-4 w-4 text-warning-text shrink-0 mt-0.5" />
                      <div>
                        <p className="text-[13.5px] font-semibold text-warning-text">
                          I couldn&apos;t find this in the approved policies.
                        </p>
                        <p className="mt-1 text-[13px] text-warning-text/85">
                          Please check with HR before relying on an answer.
                        </p>
                      </div>
                    </div>
                  );
                }

                const feedback = feedbackMap[msg.id] ?? null;

                return (
                  <div key={msg.id} className="space-y-2.5">
                    {msg.content ? (
                      <AssistantMarkdown
                        content={msg.content}
                        sources={msg.sources || []}
                        onCitationClick={onCitationClick}
                      />
                    ) : isStreaming && isLast ? (
                      <div className="flex items-center gap-1.5 py-2">
                        <span className="h-1.5 w-1.5 rounded-full bg-muted animate-pulse" />
                        <span className="h-1.5 w-1.5 rounded-full bg-muted animate-pulse [animation-delay:150ms]" />
                        <span className="h-1.5 w-1.5 rounded-full bg-muted animate-pulse [animation-delay:300ms]" />
                      </div>
                    ) : null}

                    {/* Action row (hide while still streaming this message) */}
                    {msg.content && !(isStreaming && isLast) && (
                      <div className="flex items-center gap-1.5 pt-0.5">
                        <button
                          type="button"
                          onClick={() => toggleFeedback(msg.id, "up")}
                          aria-label="Helpful"
                          className={`p-1.5 rounded-[7px] transition-colors cursor-pointer ${
                            feedback === "up"
                              ? "text-accent bg-accent/15"
                              : "text-muted hover:text-text hover:bg-card"
                          }`}
                        >
                          <ThumbsUp className="h-3.5 w-3.5" strokeWidth={1.9} />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleFeedback(msg.id, "down")}
                          aria-label="Not helpful"
                          className={`p-1.5 rounded-[7px] transition-colors cursor-pointer ${
                            feedback === "down"
                              ? "text-warning-text bg-warning-bg"
                              : "text-muted hover:text-text hover:bg-card"
                          }`}
                        >
                          <ThumbsDown
                            className="h-3.5 w-3.5"
                            strokeWidth={1.9}
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopy(msg.id, msg.content)}
                          aria-label="Copy answer"
                          className="p-1.5 rounded-[7px] text-muted hover:text-text hover:bg-card transition-colors cursor-pointer"
                        >
                          {copiedId === msg.id ? (
                            <Check className="h-3.5 w-3.5 text-accent" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" strokeWidth={1.9} />
                          )}
                        </button>

                        {msg.cached && (
                          <span className="ml-1 inline-flex items-center gap-1 rounded-full bg-card border border-border px-2 py-[2px] text-[11px] font-medium text-muted">
                            <Zap className="h-3 w-3 text-muted" />
                            Cached
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="px-5 pb-4 pt-2 shrink-0">
            <div className="mx-auto w-full max-w-[720px]">
              {renderComposer("Ask a follow-up about company policy...")}
              <p className="mt-2 text-center text-[11px] text-muted">
                Check important decisions against the cited policy.
              </p>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}