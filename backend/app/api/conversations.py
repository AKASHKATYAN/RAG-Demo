from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel

from app.auth.deps import CurrentUser, get_current_user
from app.db.supabase import supabase
from app.logger import logger

router = APIRouter(prefix="/api/v1/conversations", tags=["Conversations"])


class CreateConversationRequest(BaseModel):
    title: str = "New Chat"


@router.get("")
def list_conversations(current_user: CurrentUser = Depends(get_current_user)):
    """List all chat threads belonging to the logged-in user, newest first."""
    try:
        res = (
            supabase.table("conversations")
            .select("id, title, created_at, updated_at")
            .eq("user_id", current_user.user_id)
            .order("updated_at", desc=True)
            .execute()
        )
        return {"conversations": res.data or []}
    except Exception as exc:
        logger.exception(f"Failed to list conversations for {current_user.user_id}: {exc}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to load conversations.",
        )


@router.post("", status_code=status.HTTP_201_CREATED)
def create_conversation(
    req: CreateConversationRequest,
    current_user: CurrentUser = Depends(get_current_user),
):
    """Create a new empty chat thread for the logged-in user."""
    title = (req.title or "New Chat").strip()[:80]
    try:
        res = (
            supabase.table("conversations")
            .insert({"user_id": current_user.user_id, "title": title})
            .execute()
        )
        if not res.data:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to create conversation.",
            )
        return res.data[0]
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception(f"Failed to create conversation for {current_user.user_id}: {exc}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to create conversation.",
        )


@router.get("/{conversation_id}/messages")
def get_conversation_messages(
    conversation_id: str,
    current_user: CurrentUser = Depends(get_current_user),
):
    """Fetch all messages + citation sources for a single thread owned by the user."""
    try:
        # 1. Verify ownership first
        conv = (
            supabase.table("conversations")
            .select("id, title")
            .eq("id", conversation_id)
            .eq("user_id", current_user.user_id)
            .limit(1)
            .execute()
        )
        if not conv.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Conversation not found.",
            )

        # 2. Fetch ordered messages
        msgs = (
            supabase.table("messages")
            .select("id, role, content, sources, created_at")
            .eq("conversation_id", conversation_id)
            .eq("user_id", current_user.user_id)
            .order("created_at", desc=False)
            .execute()
        )
        return {
            "conversation": conv.data[0],
            "messages": msgs.data or [],
        }
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception(
            f"Failed to fetch messages for conv={conversation_id}, user={current_user.user_id}: {exc}"
        )
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to load messages.",
        )


@router.delete("/{conversation_id}", status_code=status.HTTP_200_OK)
def delete_conversation(
    conversation_id: str,
    current_user: CurrentUser = Depends(get_current_user),
):
    """Delete a conversation owned by the user (messages cascade-delete in Postgres)."""
    try:
        res = (
            supabase.table("conversations")
            .delete()
            .eq("id", conversation_id)
            .eq("user_id", current_user.user_id)
            .execute()
        )
        if not res.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Conversation not found.",
            )
        return {"deleted": True, "id": conversation_id}
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception(
            f"Failed to delete conv={conversation_id}, user={current_user.user_id}: {exc}"
        )
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to delete conversation.",
        )