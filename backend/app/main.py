import hashlib
import tempfile
import time
import uuid
from contextlib import asynccontextmanager
from app.api.auth import router as auth_router
from app.api.conversations import router as conversations_router
from fastapi import Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from fastapi.middleware.cors import CORSMiddleware

from app.auth.deps import CurrentUser, get_current_user
from app.db.supabase import supabase
from app.generation.chat import stream_policy_chat
from app.generation.guardrails import check_input_guardrails
from app.services.cache import check_rate_limit

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile,Depends
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel
from app.auth.deps import CurrentUser, get_current_user, require_role
from app.db.supabase import supabase
from app.db.weaviate_db import init_weaviate_collection
from app.generation.chat import stream_policy_chat
from app.generation.guardrails import check_input_guardrails
from app.ingestion.pipeline import run_ingestion
from app.logger import logger
from app.retrieval.search import hybrid_search_and_rerank


class SearchRequest(BaseModel):
    query: str
    user_role: str = "employee"
    department: str | None = None
    top_k: int = 8


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Starting up: initializing Weaviate collection...")
    init_weaviate_collection()
    logger.info("Weaviate collection ready.")
    yield
    logger.info("Shutting down Enterprise Policy Copilot API.")


app = FastAPI(
    title="Enterprise Policy Copilot API",
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "https://rag-demo-git-main-sih-c1ad.vercel.app"
    ],
    allow_origin_regex=r"https://.*\.vercel\.app",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def log_requests(request: Request, call_next):
    request_id = str(uuid.uuid4())[:8]
    start = time.perf_counter()
    logger.info(f"[{request_id}] START {request.method} {request.url.path}")

    try:
        response = await call_next(request)
        duration_ms = (time.perf_counter() - start) * 1000
        logger.info(
            f"[{request_id}] END {request.method} {request.url.path} "
            f"| status={response.status_code} | {duration_ms:.1f}ms"
        )
        response.headers["X-Request-ID"] = request_id
        return response
    except Exception as exc:
        duration_ms = (time.perf_counter() - start) * 1000
        logger.exception(
            f"[{request_id}] CRASH {request.method} {request.url.path} "
            f"| {duration_ms:.1f}ms | error={exc}"
        )
        return JSONResponse(
            status_code=500,
            content={"detail": "Internal server error", "request_id": request_id},
        )


@app.get("/health")
def health_check():
    return {"status": "ok"}


@app.post("/api/v1/documents/upload")
async def upload_document(
    file: UploadFile = File(...),
    department: str = Form(...),
    access_level: str = Form(...),
    current_user: CurrentUser = Depends(require_role("admin")
)):
    if not file.filename.lower().endswith(".pdf"):
        logger.warning(f"Rejected non-PDF upload: {file.filename}")
        raise HTTPException(status_code=400, detail="Only PDF files are supported.")

    raw_bytes = await file.read()
    file_hash = hashlib.sha256(raw_bytes).hexdigest()

    # Deduplication check
    existing = (
        supabase.table("documents")
        .select("id")
        .eq("sha256_hash", file_hash)
        .execute()
    )
    if existing.data:
        logger.info(f"Skipped duplicate document: {file.filename} ({file_hash[:8]})")
        return {"status": "skipped", "message": "Identical document already indexed."}

    with tempfile.NamedTemporaryFile(delete=False, suffix=".pdf") as tmp:
        tmp.write(raw_bytes)
        tmp_path = tmp.name

    result = run_ingestion(
        file_path=tmp_path,
        filename=file.filename,
        file_hash=file_hash,
        department=department,
        access_level=access_level,
    )
    return {"status": "indexed", **result}


@app.post("/api/v1/search")
def search_policies(payload: SearchRequest):
    guard = check_input_guardrails(payload.query)
    if not guard.allowed:
        raise HTTPException(status_code=400, detail=guard.reason)

    return hybrid_search_and_rerank(
        query=guard.sanitized_text,
        user_role=payload.user_role,
        department=payload.department,
        top_k=payload.top_k,
    )


from app.services.cache import check_rate_limit


class FeedbackRequest(BaseModel):
    query: str
    answer: str
    rating: int  # 1 = thumbs up, -1 = thumbs down
    comment: str | None = None


from fastapi import Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from app.auth.deps import CurrentUser, get_current_user
from app.db.supabase import supabase
from app.generation.chat import stream_policy_chat
from app.generation.guardrails import check_input_guardrails
from app.services.cache import check_rate_limit


class ChatRequest(BaseModel):
    query: str
    conversation_id: str | None = None
    top_k: int = 8


def _get_or_create_conversation(
    user_id: str,
    conversation_id: str | None,
    first_query: str,
) -> str:
    """Verify ownership of an existing thread, or auto-create a new one."""
    if conversation_id:
        existing = (
            supabase.table("conversations")
            .select("id")
            .eq("id", conversation_id)
            .eq("user_id", user_id)
            .limit(1)
            .execute()
        )
        if not existing.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Conversation not found.",
            )
        return conversation_id

    title = first_query.strip()[:50] or "New Chat"
    created = (
        supabase.table("conversations")
        .insert({"user_id": user_id, "title": title})
        .execute()
    )
    if not created.data:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to create conversation.",
        )
    return str(created.data[0]["id"])





class ChatRequest(BaseModel):
    query: str
    conversation_id: str | None = None
    top_k: int = 8


def _get_or_create_conversation(
    user_id: str,
    conversation_id: str | None,
    first_query: str,
) -> str:
    """Verify ownership of an existing thread, or auto-create a new one."""
    if conversation_id:
        existing = (
            supabase.table("conversations")
            .select("id")
            .eq("id", conversation_id)
            .eq("user_id", user_id)
            .limit(1)
            .execute()
        )
        if not existing.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Conversation not found.",
            )
        return conversation_id

    title = first_query.strip()[:50] or "New Chat"
    created = (
        supabase.table("conversations")
        .insert({"user_id": user_id, "title": title})
        .execute()
    )
    if not created.data:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to create conversation.",
        )
    return str(created.data[0]["id"])


@app.post("/api/v1/chat")
def chat_endpoint(
    req: ChatRequest,
    current_user: CurrentUser = Depends(get_current_user),
):
    # 1. Rate-limit by authenticated user_id (not shared office IP)
    if not check_rate_limit(current_user.user_id):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Rate limit exceeded. Please wait a minute.",
        )

    # 2. Input guardrails (length, injection, PII masking)
    guard = check_input_guardrails(req.query)
    if not guard.allowed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=guard.reason,
        )
    sanitized_query = guard.sanitized_text

    # 3. Ensure conversation exists and belongs to current_user
    conv_id = _get_or_create_conversation(
        user_id=current_user.user_id,
        conversation_id=req.conversation_id,
        first_query=sanitized_query,
    )

    # 4. Persist user message immediately (sanitized so PII never hits Postgres)
    supabase.table("messages").insert(
        {
            "conversation_id": conv_id,
            "user_id": current_user.user_id,
            "role": "user",
            "content": sanitized_query,
            "sources": [],
        }
    ).execute()

    return StreamingResponse(
        stream_policy_chat(
            query=sanitized_query,
            user_id=current_user.user_id,
            conversation_id=conv_id,
            user_role=current_user.role,
            department=current_user.department,
            top_k=req.top_k,
        ),
        media_type="text/event-stream",
    )


@app.post("/api/v1/feedback")
def submit_feedback(payload: FeedbackRequest):
    logger.info(f"Feedback received | rating={payload.rating} | query='{payload.query[:60]}'")
    # Optional: insert into a Supabase `feedback` table once you create it
    return {"status": "recorded", "rating": payload.rating}

app.include_router(auth_router)


app.include_router(conversations_router)