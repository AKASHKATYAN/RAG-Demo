"use client";

import { useEffect, useRef } from "react";
import { FileText, X } from "lucide-react";
import type { SourceCitation } from "@/lib/types";

interface CitationDrawerProps {
  isOpen: boolean;
  sources: SourceCitation[];
  selectedSourceKey: string | null;
  onClose: () => void;
  onSelectSource: (key: string) => void;
}

export function getSourceKey(source: SourceCitation, index: number): string {
  return `${source.filename}::${source.page_num}::${index}`;
}

export default function CitationDrawer({
  isOpen,
  sources,
  selectedSourceKey,
  onClose,
  onSelectSource,
}: CitationDrawerProps) {
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    if (!isOpen || !selectedSourceKey) return;
    const el = cardRefs.current[selectedSourceKey];
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [isOpen, selectedSourceKey]);

  if (!isOpen) return null;

  const passageLabel =
    sources.length === 1 ? "1 passage" : `${sources.length} passages`;

  const drawerContent = (
    <aside className="flex h-full w-[340px] max-w-[90vw] flex-col bg-sidebar border-l border-border shrink-0">
      {/* Header */}
      <div className="flex items-start justify-between px-5 pt-5 pb-4 border-b border-border/70">
        <div>
          <h2 className="font-serif text-[20px] leading-tight font-medium text-text">
            Sources
          </h2>
          <p className="mt-1 text-[11.5px] text-muted">
            {passageLabel} · score shows rerank relevance
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close sources drawer"
          className="p-1.5 rounded-[8px] text-muted hover:text-text hover:bg-card transition-colors cursor-pointer"
        >
          <X className="h-4 w-4" strokeWidth={1.9} />
        </button>
      </div>

      {/* Source cards */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
        {sources.length === 0 ? (
          <div className="rounded-[12px] border border-dashed border-border bg-card/40 px-4 py-8 text-center">
            <FileText className="h-5 w-5 text-muted mx-auto mb-2" />
            <p className="text-[13px] font-medium text-text">No sources yet</p>
            <p className="mt-1 text-[12px] text-muted leading-relaxed">
              Ask a policy question or click a citation pill to inspect source
              passages here.
            </p>
          </div>
        ) : (
          sources.map((source, index) => {
            const key = getSourceKey(source, index);
            const isSelected = key === selectedSourceKey;
            const score =
              typeof source.rerank_score === "number"
                ? source.rerank_score.toFixed(2)
                : null;

            return (
              <div
                key={key}
                ref={(el) => {
                  cardRefs.current[key] = el;
                }}
                onClick={() => onSelectSource(key)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectSource(key);
                  }
                }}
                className={`rounded-[12px] bg-card p-3.5 transition-colors cursor-pointer border ${
                  isSelected
                    ? "border-accent ring-1 ring-accent/40"
                    : "border-border hover:border-muted/60"
                }`}
              >
                {/* Top row: Filename + Score */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <FileText
                      className="h-3.5 w-3.5 text-muted shrink-0"
                      strokeWidth={1.9}
                    />
                    <span className="text-[12.5px] font-semibold text-text truncate">
                      {source.filename}
                    </span>
                  </div>
                  {score !== null && (
                    <span className="shrink-0 rounded-[6px] bg-bg border border-border px-1.5 py-[1px] text-[10.5px] font-medium text-muted tabular-nums">
                      {score}
                    </span>
                  )}
                </div>

                {/* Page & Section */}
                <p className="mt-1 text-[11px] text-muted truncate">
                  Page {source.page_num}
                  {source.section_header ? ` · ${source.section_header}` : ""}
                </p>

                {/* Excerpt */}
                <div className="mt-2.5 rounded-[8px] bg-bg/60 border border-border/50 px-3 py-2.5">
                  <p className="font-serif text-[13px] leading-[1.6] text-text/95">
                    <mark className="bg-warning-bg/80 text-text px-1 py-[1px] rounded-[4px] box-decoration-clone">
                      {source.excerpt}
                    </mark>
                  </p>
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop right panel */}
      <div className="hidden lg:flex h-full shrink-0">{drawerContent}</div>

      {/* Mobile / tablet slide-over */}
      <div className="fixed inset-0 z-50 flex justify-end lg:hidden">
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-[1px]"
          onClick={onClose}
          aria-hidden="true"
        />
        <div className="relative z-10 h-full">{drawerContent}</div>
      </div>
    </>
  );
}