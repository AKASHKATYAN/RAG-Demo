import os
from typing import Generator
from groq import Groq
from google import genai
from google.genai import types
from app.config import settings
from app.logger import logger

_groq_client = Groq(api_key=settings.GROQ_API_KEY)
_gemini_key = os.getenv("GEMINI_API_KEY")
_gemini_client = genai.Client(api_key=_gemini_key) if _gemini_key else None


def stream_llm_with_fallback(
    system_prompt: str,
    user_message: str,
    temperature: float = 0.1,
    max_tokens: int = 1024,
) -> Generator[str, None, None]:
    # 1. Primary: Groq (ultra-fast)
    try:
        stream = _groq_client.chat.completions.create(
            model="openai/gpt-oss-20b",
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_message},
            ],
            temperature=temperature,
            max_tokens=max_tokens,
            stream=True,
        )
        for chunk in stream:
            delta = chunk.choices[0].delta.content
            if delta:
                yield delta
        return
    except Exception as groq_exc:
        logger.warning(f"Groq failed, falling back to Gemini: {groq_exc}")

    # 2. Fallback: Gemini (via google-genai SDK)
    if _gemini_client is None:
        raise RuntimeError("Groq failed and GEMINI_API_KEY is not configured for fallback.")

    response_stream = _gemini_client.models.generate_content_stream(
        model="gemini-3.8-flash",
        contents=user_message,
        config=types.GenerateContentConfig(
            system_instruction=system_prompt,
            temperature=temperature,
            max_output_tokens=max_tokens,
        ),
    )
    for chunk in response_stream:
        if chunk.text:
            yield chunk.text