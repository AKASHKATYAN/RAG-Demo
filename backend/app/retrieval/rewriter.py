from groq import Groq
from app.config import settings
from app.logger import logger

_groq_client = Groq(api_key=settings.GROQ_API_KEY)

SYSTEM_PROMPT = """You are a search query optimizer for an Enterprise Policy & HR Copilot.
Rewrite the user's question into a clear, standalone search query optimized for keyword + semantic search.
- Expand common HR/policy abbreviations if helpful (e.g., WFH -> work from home, PTO -> paid time off / leave).
- Do NOT answer the question.
- Return ONLY the rewritten query text, with no quotes or preamble."""


def rewrite_query(user_query: str) -> str:
    try:
        response = _groq_client.chat.completions.create(
            model="openai/gpt-oss-20b",
            messages=[
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": user_query},
            ],
            temperature=0.0,
            max_tokens=250,
        )
        rewritten = response.choices[0].message.content.strip()
        logger.info(f"Query rewritten | original='{user_query}' -> rewritten='{rewritten}'")
        return rewritten or user_query
    except Exception as exc:
        logger.warning(f"Query rewrite failed, using original query: {exc}")
        return user_query