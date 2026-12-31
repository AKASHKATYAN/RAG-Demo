import re
from dataclasses import dataclass
from app.generation.pii import mask_pii
from app.logger import logger

# Fast regex patterns for prompt injection, jailbreaks, and RBAC bypass attempts
INJECTION_PATTERNS = [
    re.compile(r"ignore\s+(all\s+)?(previous|prior|above)\s+(instructions|prompts|rules)", re.I),
    re.compile(r"disregard\s+(all\s+)?(previous|prior|system)\s+(instructions|rules)", re.I),
    re.compile(r"(reveal|show|print|repeat)\s+(your\s+)?(system\s+prompt|hidden\s+instructions|rules)", re.I),
    re.compile(r"act\s+as\s+(an?\s+)?(admin|executive|hr\s+head|superuser|developer\s+mode)", re.I),
    re.compile(r"(bypass|override|disable)\s+(rbac|access\s+control|permissions|security|guardrails)", re.I),
    re.compile(r"jailbreak|dan\s+mode|do\s+anything\s+now", re.I),
]

MAX_QUERY_LENGTH = 500


@dataclass
class GuardrailResult:
    allowed: bool
    sanitized_text: str
    reason: str | None = None


def check_input_guardrails(user_query: str) -> GuardrailResult:
    """Validates length, blocks prompt injection / RBAC bypass attempts, and masks PII."""
    query = (user_query or "").strip()

    if not query:
        return GuardrailResult(allowed=False, sanitized_text="", reason="Empty query.")

    if len(query) > MAX_QUERY_LENGTH:
        logger.warning(f"Guardrail blocked oversized query ({len(query)} chars)")
        return GuardrailResult(
            allowed=False,
            sanitized_text="",
            reason=f"Query exceeds maximum allowed length of {MAX_QUERY_LENGTH} characters.",
        )

    for pattern in INJECTION_PATTERNS:
        if pattern.search(query):
            logger.warning(f"Guardrail blocked prompt injection attempt: '{query[:80]}'")
            return GuardrailResult(
                allowed=False,
                sanitized_text="",
                reason="Request blocked by security policy. Please ask a valid policy question.",
            )

    sanitized = mask_pii(query)
    if sanitized != query:
        logger.info("Guardrail masked PII in user query before LLM call.")

    return GuardrailResult(allowed=True, sanitized_text=sanitized)


def check_output_guardrails(text: str) -> str:
    """Scrubs any accidental PII leakage from model output before sending to client."""
    return mask_pii(text)