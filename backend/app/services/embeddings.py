from fastembed import TextEmbedding

MODEL_NAME = "BAAI/bge-small-en-v1.5"
_model: TextEmbedding | None = None

def get_embedding_model() -> TextEmbedding:
    global _model
    if _model is None:
        _model = TextEmbedding(model_name=MODEL_NAME)
    return _model

def embed_texts(texts: list[str]) -> list[list[float]]:
    """Generates normalized 384-dim dense vectors for a batch of texts."""
    if not texts:
        return []
    model = get_embedding_model()
    return [vec.tolist() for vec in model.embed(texts)]

def embed_query(query: str) -> list[float]:
    """Generates a single 384-dim dense vector for a search query."""
    return embed_texts([query])[0]