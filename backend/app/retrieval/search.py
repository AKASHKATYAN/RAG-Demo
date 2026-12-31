import time
from weaviate.classes.query import Filter, MetadataQuery
from app.config import settings
from app.db.supabase import supabase
from app.db.weaviate_db import get_weaviate_client
from app.services.embeddings import embed_query
from app.retrieval.rewriter import rewrite_query
from app.retrieval.reranker import rerank_chunks
from app.logger import logger

# Define access hierarchy: higher roles can view lower-tier policies
ROLE_HIERARCHY = {
    "employee": ["employee"],
    "manager": ["employee", "manager"],
    "executive": ["employee", "manager", "executive"],
    "admin": ["employee", "manager", "executive", "admin"],
}


def hybrid_search_and_rerank(
    query: str,
    user_role: str = "employee",
    department: str | None = None,
    candidate_limit: int = 20,
    top_k: int = 5,
) -> dict:
    start = time.perf_counter()

    # 1. Rewrite query
    search_query = rewrite_query(query)

    # 2. Dense vector embedding (FastEmbed)
    query_vector = embed_query(search_query)

    # 3. Build RBAC + active-version filter inside Weaviate
    normalized_role = (user_role or "employee").strip().lower()
    normalized_dept = department.strip() if department else None

    allowed_levels = ROLE_HIERARCHY.get(normalized_role, ["employee"])
    weaviate_filter = Filter.by_property("is_active").equal(True) & (
        Filter.by_property("access_level").contains_any(allowed_levels)
    )

    # Admin or "ALL" bypasses department restriction
    if (
        normalized_dept
        and normalized_dept.upper() != "ALL"
        and normalized_role != "admin"
    ):
        weaviate_filter = weaviate_filter & Filter.by_property("department").equal(
            normalized_dept
        )

    # 4. Hybrid search (Dense + BM25)
    with get_weaviate_client() as client:
        collection = client.collections.get(settings.WEAVIATE_COLLECTION)
        response = collection.query.hybrid(
            query=search_query,
            vector=query_vector,
            alpha=0.5,  # 0.0 = pure BM25, 1.0 = pure Vector, 0.5 = balanced
            limit=candidate_limit,
            filters=weaviate_filter,
            return_metadata=MetadataQuery(score=True),
        )

    candidates = []
    for obj in response.objects:
        item = dict(obj.properties)
        item["hybrid_score"] = obj.metadata.score if obj.metadata else 0.0
        candidates.append(item)

    logger.info(
        f"Hybrid search returned {len(candidates)} candidates "
        f"| role={normalized_role} | dept={normalized_dept or 'ALL'}"
    )

    if not candidates:
        return {
            "original_query": query,
            "rewritten_query": search_query,
            "results": [],
            "latency_ms": round((time.perf_counter() - start) * 1000, 1),
        }

    # 5. Cross-encoder reranking with FlashRank
    top_children = rerank_chunks(search_query, candidates, top_k=top_k)

    # 6. Fetch unique parent chunks from Supabase for full context
    parent_ids = list({c["parent_id"] for c in top_children if c.get("parent_id")})
    parent_map = {}
    if parent_ids:
        res = (
            supabase.table("parent_chunks")
            .select("id, content, page_num, section_header")
            .in_("id", parent_ids)
            .execute()
        )
        parent_map = {row["id"]: row for row in res.data}

    results = []
    for child in top_children:
        parent = parent_map.get(child.get("parent_id"))
        results.append(
            {
                "filename": child.get("filename"),
                "page_num": child.get("page_num"),
                "section_header": child.get("section_header"),
                "department": child.get("department"),
                "access_level": child.get("access_level"),
                "rerank_score": round(child.get("rerank_score", 0.0), 4),
                "matched_child_text": child.get("content"),
                "parent_context": parent["content"] if parent else child.get("content"),
            }
        )

    elapsed_ms = round((time.perf_counter() - start) * 1000, 1)
    logger.info(f"Phase 2 retrieval completed in {elapsed_ms}ms | top_k={len(results)}")

    return {
        "original_query": query,
        "rewritten_query": search_query,
        "results": results,
        "latency_ms": elapsed_ms,
    }