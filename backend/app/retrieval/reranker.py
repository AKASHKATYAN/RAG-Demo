from flashrank import Ranker, RerankRequest
from app.logger import logger

_ranker: Ranker | None = None


def get_ranker() -> Ranker:
    global _ranker
    if _ranker is None:
        logger.info("Loading FlashRank reranker model...")
        _ranker = Ranker(model_name="ms-marco-TinyBERT-L-2-v2")
    return _ranker


def rerank_chunks(query: str, chunks: list[dict], top_k: int = 5) -> list[dict]:
    if not chunks:
        return []

    ranker = get_ranker()
    passages = [
        {"id": idx, "text": chunk["content"], "meta": chunk}
        for idx, chunk in enumerate(chunks)
    ]

    rerank_request = RerankRequest(query=query, passages=passages)
    results = ranker.rerank(rerank_request)

    reranked = []
    for item in results[:top_k]:
        meta = dict(item["meta"])
        meta["rerank_score"] = float(item["score"])
        reranked.append(meta)

    return reranked