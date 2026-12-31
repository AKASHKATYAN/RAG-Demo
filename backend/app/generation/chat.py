import json
from datetime import datetime, timezone
from typing import Generator

from app.config import settings
from app.db.supabase import supabase
from app.generation.guardrails import check_input_guardrails, check_output_guardrails
from app.generation.llm_router import stream_llm_with_fallback
from app.generation.pii import mask_pii
from app.logger import logger
from app.retrieval.search import hybrid_search_and_rerank
from app.services.cache import get_cached_answer, set_cached_answer

# Tune via env var; start low for TinyBERT (0.014 on broad queries) or raise to 0.35 for MiniLM
MIN_RERANK_SCORE = settings.MIN_RERANK_SCORE

ABSTENTION_MESSAGE = (
    "I couldn't find enough reliable information in the authorized documents to answer this."
)

SYSTEM_PROMPT = """You are an Enterprise Policy & HR Copilot.
Answer the user's question STRICTLY using the provided policy excerpts below.
Rules:
1. Every factual claim MUST have an inline citation in the exact format: [Doc: FILENAME, Page PAGE] (e.g., [Doc: HR_Policy_v3.pdf, Page 12]).
2. If the provided excerpts do not contain enough information to answer the question, say: "I couldn't find enough reliable information in the authorized documents to answer this."
3. Be concise, clear, and structured (use bullet points for multi-part rules)."""


def _sse(event: str, data: dict | list | str) -> str:
    payload = json.dumps(data) if isinstance(data, (dict, list)) else json.dumps({"text": data})
    return f"event: {event}\ndata: {payload}\n\n"


def _deduplicate_parents(results: list[dict]) -> list[dict]:
    """Deduplicate overlapping parent sections while keeping the highest-ranked match."""
    seen = set()
    unique = []
    for item in results:
        key = (item.get("filename"), item.get("page_num"), item.get("parent_context"))
        if key in seen:
            continue
        seen.add(key)
        unique.append(item)
    return unique


def _persist_assistant_message(
    conversation_id: str | None,
    user_id: str | None,
    content: str,
    sources: list[dict],
) -> None:
    """Save the assistant turn and bump conversation updated_at in Supabase."""
    if not conversation_id or not user_id:
        return
    try:
        supabase.table("messages").insert(
            {
                "conversation_id": conversation_id,
                "user_id": user_id,
                "role": "assistant",
                "content": content,
                "sources": sources,
            }
        ).execute()
        supabase.table("conversations").update(
            {"updated_at": datetime.now(timezone.utc).isoformat()}
        ).eq("id", conversation_id).eq("user_id", user_id).execute()
    except Exception as exc:
        logger.warning(f"Failed to persist assistant message for conv={conversation_id}: {exc}")


def stream_policy_chat(
    query: str,
    user_id: str | None = None,
    conversation_id: str | None = None,
    user_role: str = "employee",
    department: str | None = None,
    top_k: int = 8,
) -> Generator[str, None, None]:
    # 0. Input Security & PII Guardrail
    guard = check_input_guardrails(query)
    if not guard.allowed:
        yield _sse("token", guard.reason)
        yield _sse("sources", [])
        yield _sse(
            "done",
            {
                "abstained": True,
                "blocked_by_guardrail": True,
                "conversation_id": conversation_id,
            },
        )
        return

    safe_query = guard.sanitized_text

    # 1. Redis (or local RAM) Cache Check — bypass retrieval & LLM on repeat queries
    cached = get_cached_answer(safe_query, user_role, department)
    if cached:
        yield _sse("token", cached["answer"])
        yield _sse("sources", cached["sources"])
        _persist_assistant_message(
            conversation_id, user_id, cached["answer"], cached["sources"]
        )
        yield _sse(
            "done",
            {
                "abstained": False,
                "cached": True,
                "conversation_id": conversation_id,
            },
        )
        return

    # 2. Parent-Document Context Assembly (top 5-8 FlashRank winners -> deduplicated parents)
    retrieval = hybrid_search_and_rerank(
        query=safe_query,
        user_role=user_role,
        department=department,
        top_k=top_k,
    )
    results = _deduplicate_parents(retrieval.get("results", []))

    # 3. Abstention & Confidence Gate (bypass LLM entirely if below threshold)
    top_score = results[0]["rerank_score"] if results else 0.0
    if not results or top_score < MIN_RERANK_SCORE:
        logger.info(
            f"Abstention gate triggered | top_score={top_score} < {MIN_RERANK_SCORE} | query='{safe_query}'"
        )
        yield _sse("token", ABSTENTION_MESSAGE)
        yield _sse("sources", [])
        _persist_assistant_message(conversation_id, user_id, ABSTENTION_MESSAGE, [])
        yield _sse(
            "done",
            {
                "abstained": True,
                "cached": False,
                "top_score": top_score,
                "conversation_id": conversation_id,
            },
        )
        return

    # 4. PII Masking & Strict Citation Prompt Assembly
    context_blocks = []
    sources_payload = []

    for idx, item in enumerate(results, start=1):
        fname = item.get("filename", "Unknown")
        page = item.get("page_num", "?")
        section = item.get("section_header", "General")
        content = mask_pii(item.get("parent_context", ""))

        context_blocks.append(
            f"[Source {idx}] Doc: {fname} | Page: {page} | Section: {section}\n{content}"
        )
        sources_payload.append(
            {
                "id": idx,
                "filename": fname,
                "page_num": page,
                "section_header": section,
                "rerank_score": item.get("rerank_score"),
                "excerpt": item.get("matched_child_text", ""),
            }
        )

    user_message = (
        "Policy Excerpts:\n\n"
        + "\n\n---\n\n".join(context_blocks)
        + f"\n\nUser Question: {safe_query}"
    )

    # 5. Stream via Groq (with Gemini fallback), scrub output, cache, persist, and send citations
    full_answer_parts = []
    try:
        for delta in stream_llm_with_fallback(SYSTEM_PROMPT, user_message):
            safe_delta = check_output_guardrails(delta)
            full_answer_parts.append(safe_delta)
            yield _sse("token", safe_delta)

        full_answer = "".join(full_answer_parts)
        set_cached_answer(safe_query, user_role, department, full_answer, sources_payload)
        _persist_assistant_message(conversation_id, user_id, full_answer, sources_payload)

        yield _sse("sources", sources_payload)
        yield _sse(
            "done",
            {
                "abstained": False,
                "cached": False,
                "top_score": top_score,
                "conversation_id": conversation_id,
            },
        )

    except Exception as exc:
        logger.exception(f"Both Groq and Gemini generation failed: {exc}")
        yield _sse("error", {"message": "Generation failed. Please try again."})