"use client";

import { useMemo } from "react";
import {
  LogOut,
  Plus,
  Settings,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import type { Conversation, UserProfile } from "@/lib/types";

interface SidebarProps {
  user: UserProfile;
  conversations: Conversation[];
  activeConversationId: string | null;
  isLoadingConversations: boolean;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  onNewChat: () => void;
  onSelectConversation: (conversationId: string) => void;
  onDeleteConversation: (conversationId: string) => void;
  onOpenAdmin: () => void;
  onLogout: () => void;
}

interface GroupedConversations {
  label: string;
  items: Conversation[];
}

function groupConversationsByDate(
  conversations: Conversation[]
): GroupedConversations[] {
  const sorted = [...conversations].sort(
    (a, b) =>
      new Date(b.updated_at || b.created_at).getTime() -
      new Date(a.updated_at || a.created_at).getTime()
  );

  const now = new Date();
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime();
  const sevenDaysAgo = startOfToday - 7 * 24 * 60 * 60 * 1000;

  const today: Conversation[] = [];
  const previous7Days: Conversation[] = [];
  const older: Conversation[] = [];

  for (const conv of sorted) {
    const ts = new Date(conv.updated_at || conv.created_at).getTime();
    if (ts >= startOfToday) {
      today.push(conv);
    } else if (ts >= sevenDaysAgo) {
      previous7Days.push(conv);
    } else {
      older.push(conv);
    }
  }

  const groups: GroupedConversations[] = [];
  if (today.length > 0) groups.push({ label: "Today", items: today });
  if (previous7Days.length > 0) {
    groups.push({ label: "Previous 7 days", items: previous7Days });
  }
  if (older.length > 0) groups.push({ label: "Older", items: older });
  return groups;
}

export default function Sidebar({
  user,
  conversations,
  activeConversationId,
  isLoadingConversations,
  isOpenMobile,
  onCloseMobile,
  onNewChat,
  onSelectConversation,
  onDeleteConversation,
  onOpenAdmin,
  onLogout,
}: SidebarProps) {
  const groups = useMemo(
    () => groupConversationsByDate(conversations),
    [conversations]
  );

  const avatarInitial = (user.email?.[0] || "U").toUpperCase();

  const handleDeleteClick = (
    e: React.MouseEvent,
    conv: Conversation
  ) => {
    e.stopPropagation();
    const confirmed = window.confirm(
      `Delete "${conv.title || "this conversation"}"? This cannot be undone.`
    );
    if (!confirmed) return;
    onDeleteConversation(conv.id);
  };

  const sidebarContent = (
    <aside className="flex h-full w-[260px] flex-col bg-sidebar border-r border-border select-none">
      {/* Header: Logo + Brand */}
      <div className="flex items-center justify-between px-4 pt-5 pb-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-7 w-7 shrink-0 rounded-[8px] bg-accent flex items-center justify-center">
            <ShieldCheck className="h-4 w-4 text-on-accent" strokeWidth={2.2} />
          </div>
          <span className="font-serif text-[18px] font-medium tracking-[-0.01em] text-text truncate">
            Policy Copilot
          </span>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close sidebar"
          className="md:hidden p-1.5 rounded-[8px] text-muted hover:text-text hover:bg-user-bubble transition-colors"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* New Chat Button */}
      <div className="px-3 pb-4">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            onCloseMobile();
          }}
          className="w-full h-[38px] rounded-[10px] bg-card border border-border px-3 flex items-center gap-2 text-[13.5px] font-medium text-text hover:bg-user-bubble transition-colors cursor-pointer"
        >
          <Plus className="h-4 w-4 text-muted" strokeWidth={2} />
          <span>New Chat</span>
        </button>
      </div>

      {/* Scrollable Conversation History */}
      <div className="flex-1 overflow-y-auto px-2 pb-4 space-y-5">
        {isLoadingConversations ? (
          <div className="px-3 space-y-2.5 pt-2">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-8 rounded-[8px] bg-card/60 animate-pulse"
              />
            ))}
          </div>
        ) : groups.length === 0 ? (
          <p className="px-3 pt-4 text-[12.5px] text-muted">
            No conversations yet. Start a new chat above.
          </p>
        ) : (
          groups.map((group) => (
            <div key={group.label}>
              <p className="px-3 mb-1.5 text-[11.5px] font-medium text-muted/90">
                {group.label}
              </p>
              <div className="space-y-0.5">
                {group.items.map((conv) => {
                  const isActive = conv.id === activeConversationId;
                  return (
                    <div
                      key={conv.id}
                      onClick={() => {
                        onSelectConversation(conv.id);
                        onCloseMobile();
                      }}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onSelectConversation(conv.id);
                          onCloseMobile();
                        }
                      }}
                      className={`group flex items-center justify-between gap-2 rounded-[9px] px-3 py-2 text-[13.5px] transition-colors cursor-pointer ${
                        isActive
                          ? "bg-user-bubble text-text font-medium"
                          : "text-text/85 hover:bg-card/70 hover:text-text"
                      }`}
                    >
                      <span className="truncate flex-1">
                        {conv.title || "New Chat"}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => handleDeleteClick(e, conv)}
                        aria-label={`Delete ${conv.title || "conversation"}`}
                        className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded-[6px] text-muted hover:text-warning-text hover:bg-bg/60 transition-all shrink-0 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.8} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Footer */}
      <div className="border-t border-border px-3 py-3 space-y-2">
        {user.role === "admin" && (
          <button
            type="button"
            onClick={() => {
              onOpenAdmin();
              onCloseMobile();
            }}
            className="w-full h-[36px] rounded-[9px] px-2.5 flex items-center gap-2.5 text-[13.5px] font-medium text-text/90 hover:text-text hover:bg-card/80 transition-colors cursor-pointer"
          >
            <Settings className="h-4 w-4 text-muted" strokeWidth={1.8} />
            <span>Admin Panel</span>
          </button>
        )}

        <div className="flex items-center gap-2.5 px-1.5 pt-1">
          <div className="h-8 w-8 shrink-0 rounded-full bg-text text-bg flex items-center justify-center text-[13px] font-semibold">
            {avatarInitial}
          </div>

          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-medium text-text leading-tight">
              {user.email}
            </p>
            <div className="mt-1 flex items-center gap-1.5 flex-wrap">
              <span className="inline-flex items-center rounded-full bg-card border border-border px-2 py-[1px] text-[10.5px] font-medium text-muted lowercase">
                {user.role}
              </span>
              <span className="inline-flex items-center rounded-full bg-card border border-border px-2 py-[1px] text-[10.5px] font-medium text-muted">
                {user.department}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onLogout}
            aria-label="Log out"
            title="Log out"
            className="shrink-0 p-1.5 rounded-[8px] text-muted hover:text-text hover:bg-card transition-colors cursor-pointer"
          >
            <LogOut className="h-4 w-4" strokeWidth={1.8} />
          </button>
        </div>
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop fixed sidebar */}
      <div className="hidden md:flex h-full shrink-0">{sidebarContent}</div>

      {/* Mobile slide-over drawer */}
      {isOpenMobile && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
}