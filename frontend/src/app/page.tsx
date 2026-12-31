"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import AdminModal from "@/components/AdminModal";
import ChatArea from "@/components/ChatArea";
import CitationDrawer, { getSourceKey } from "@/components/CitationDrawer";
import Sidebar from "@/components/Sidebar";
import {
  deleteConversation,
  getAccessToken,
  getConversationMessages,
  getMe,
  listConversations,
  logout,
  streamChat,
} from "@/lib/api";
import type {
  ChatMessage,
  Conversation,
  SourceCitation,
  UserProfile,
} from "@/lib/types";

export default function HomePage() {
  const router = useRouter();

  const [user, setUser] = useState<UserProfile | null>(null);
  const [isInitializing, setIsInitializing] = useState(true);

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [isLoadingConversations, setIsLoadingConversations] = useState(false);
  const [activeConversationId, setActiveConversationId] = useState<
    string | null
  >(null);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);

  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isAdminOpen, setIsAdminOpen] = useState(false);

  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [drawerSources, setDrawerSources] = useState<SourceCitation[]>([]);
  const [selectedSourceKey, setSelectedSourceKey] = useState<string | null>(
    null
  );

  const abortControllerRef = useRef<AbortController | null>(null);

  const activeConversationTitle = useMemo(() => {
    if (!activeConversationId) return null;
    return (
      conversations.find((c) => c.id === activeConversationId)?.title ?? null
    );
  }, [conversations, activeConversationId]);

  const refreshConversations = useCallback(async (silent = false) => {
    if (!silent) setIsLoadingConversations(true);
    try {
      const items = await listConversations();
      setConversations(items);
    } catch {
      // Errors like 401 are already handled by apiFetch
    } finally {
      if (!silent) setIsLoadingConversations(false);
    }
  }, []);

  useEffect(() => {
    const token = getAccessToken();
    if (!token) {
      router.replace("/login");
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const profile = await getMe();
        if (cancelled) return;
        setUser(profile);
        await refreshConversations(false);
      } catch {
        if (!cancelled) router.replace("/login");
      } finally {
        if (!cancelled) setIsInitializing(false);
      }
    })();

    return () => {
      cancelled = true;
      abortControllerRef.current?.abort();
    };
  }, [router, refreshConversations]);

  const handleNewChat = () => {
    abortControllerRef.current?.abort();
    setIsStreaming(false);
    setActiveConversationId(null);
    setMessages([]);
    setDrawerSources([]);
    setSelectedSourceKey(null);
    setIsDrawerOpen(false);
  };

  const handleSelectConversation = async (conversationId: string) => {
    if (conversationId === activeConversationId && messages.length > 0) return;

    abortControllerRef.current?.abort();
    setIsStreaming(false);
    setActiveConversationId(conversationId);

    try {
      const data = await getConversationMessages(conversationId);
      const loadedMessages = data.messages || [];
      setMessages(loadedMessages);

      // Populate drawer with the latest assistant message's sources
      const lastWithSources = [...loadedMessages]
        .reverse()
        .find((m) => m.role === "assistant" && m.sources?.length > 0);
      setDrawerSources(lastWithSources?.sources ?? []);
      setSelectedSourceKey(null);
    } catch {
      setMessages([]);
      setDrawerSources([]);
      setSelectedSourceKey(null);
    }
  };

  const handleDeleteConversation = async (conversationId: string) => {
    try {
      await deleteConversation(conversationId);
      setConversations((prev) => prev.filter((c) => c.id !== conversationId));
      if (activeConversationId === conversationId) {
        setActiveConversationId(null);
        setMessages([]);
        setDrawerSources([]);
        setSelectedSourceKey(null);
        setIsDrawerOpen(false);
      }
    } catch {
      // Handled gracefully
    }
  };

  const handleLogout = async () => {
    abortControllerRef.current?.abort();
    await logout();
    router.replace("/login");
  };

  const handleCitationClick = (
    filename: string,
    page: string,
    messageSources: SourceCitation[]
  ) => {
    const sourcesToShow =
      messageSources.length > 0 ? messageSources : drawerSources;
    setDrawerSources(sourcesToShow);
    setIsDrawerOpen(true);

    const matchIndex = sourcesToShow.findIndex(
      (s) =>
        s.filename.toLowerCase() === filename.toLowerCase() &&
        String(s.page_num) === String(page)
    );

    if (matchIndex !== -1) {
      setSelectedSourceKey(getSourceKey(sourcesToShow[matchIndex], matchIndex));
    } else if (sourcesToShow.length > 0) {
      setSelectedSourceKey(getSourceKey(sourcesToShow[0], 0));
    } else {
      setSelectedSourceKey(null);
    }
  };

  const handleSendMessage = async (query: string) => {
    const tempUserId = `user-${Date.now()}`;
    const tempAssistantId = `assistant-${Date.now()}`;
    const nowIso = new Date().toISOString();

    const userMsg: ChatMessage = {
      id: tempUserId,
      role: "user",
      content: query,
      sources: [],
      created_at: nowIso,
    };

    const assistantMsg: ChatMessage = {
      id: tempAssistantId,
      role: "assistant",
      content: "",
      sources: [],
      created_at: nowIso,
    };

    setMessages((prev) => [...prev, userMsg, assistantMsg]);
    setIsStreaming(true);

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    await streamChat(
      {
        query,
        conversation_id: activeConversationId,
      },
      {
        signal: controller.signal,
        onToken: (text) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === tempAssistantId ? { ...m, content: m.content + text } : m
            )
          );
        },
        onSources: (sources) => {
          setMessages((prev) =>
            prev.map((m) => (m.id === tempAssistantId ? { ...m, sources } : m))
          );
          if (sources.length > 0) {
            setDrawerSources(sources);
            setIsDrawerOpen(true);
            setSelectedSourceKey(getSourceKey(sources[0], 0));
          }
        },
        onDone: (meta) => {
          setIsStreaming(false);
          setMessages((prev) =>
            prev.map((m) =>
              m.id === tempAssistantId
                ? {
                    ...m,
                    cached: meta.cached,
                    abstained: meta.abstained,
                    top_score: meta.top_score,
                  }
                : m
            )
          );
          if (meta.conversation_id) {
            setActiveConversationId(meta.conversation_id);
          }
          void refreshConversations(true);
        },
        onError: (message) => {
          setIsStreaming(false);
          setMessages((prev) =>
            prev.map((m) =>
              m.id === tempAssistantId
                ? {
                    ...m,
                    content: message,
                    isError: true,
                  }
                : m
            )
          );
        },
      }
    );
  };

  if (isInitializing || !user) {
    return (
      <main className="h-screen w-screen bg-bg flex items-center justify-center">
        <Loader2 className="h-5 w-5 animate-spin text-muted" />
      </main>
    );
  }

  return (
    <main className="flex h-screen w-screen overflow-hidden bg-bg text-text">
      <Sidebar
        user={user}
        conversations={conversations}
        activeConversationId={activeConversationId}
        isLoadingConversations={isLoadingConversations}
        isOpenMobile={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
        onNewChat={handleNewChat}
        onSelectConversation={handleSelectConversation}
        onDeleteConversation={handleDeleteConversation}
        onOpenAdmin={() => setIsAdminOpen(true)}
        onLogout={handleLogout}
      />

      <ChatArea
        user={user}
        conversationTitle={activeConversationTitle}
        messages={messages}
        isStreaming={isStreaming}
        isDrawerOpen={isDrawerOpen}
        onToggleDrawer={() => setIsDrawerOpen((prev) => !prev)}
        onCitationClick={handleCitationClick}
        onSendMessage={handleSendMessage}
        onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
      />

      <CitationDrawer
        isOpen={isDrawerOpen}
        sources={drawerSources}
        selectedSourceKey={selectedSourceKey}
        onClose={() => setIsDrawerOpen(false)}
        onSelectSource={(key) => setSelectedSourceKey(key)}
      />

      {user.role === "admin" &&(<AdminModal
        isOpen={isAdminOpen}
        onClose={() => setIsAdminOpen(false)}
      />
      )}
    </main>
  );
}