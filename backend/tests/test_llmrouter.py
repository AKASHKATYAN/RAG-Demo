from types import SimpleNamespace
from app.generation import llm_router


def test_groq_primary_stream(monkeypatch):
    fake_chunks = [
        SimpleNamespace(choices=[SimpleNamespace(delta=SimpleNamespace(content="Hello "))]),
        SimpleNamespace(choices=[SimpleNamespace(delta=SimpleNamespace(content="world"))]),
    ]
    monkeypatch.setattr(
        llm_router._groq_client.chat.completions,
        "create",
        lambda **kwargs: iter(fake_chunks),
    )

    tokens = list(llm_router.stream_llm_with_fallback("sys", "user"))
    assert "".join(tokens) == "Hello world"


def test_falls_back_to_gemini_when_groq_fails(monkeypatch):
    def fail_groq(**kwargs):
        raise RuntimeError("429 Rate limit reached")

    class FakeGeminiModels:
        def generate_content_stream(self, **kwargs):
            return iter([SimpleNamespace(text="Fallback "), SimpleNamespace(text="answer")])

    fake_gemini = SimpleNamespace(models=FakeGeminiModels())

    monkeypatch.setattr(llm_router._groq_client.chat.completions, "create", fail_groq)
    monkeypatch.setattr(llm_router, "_gemini_client", fake_gemini)

    tokens = list(llm_router.stream_llm_with_fallback("sys", "user"))
    assert "".join(tokens) == "Fallback answer"