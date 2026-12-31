from types import SimpleNamespace

from fastapi.testclient import TestClient

from app import main
from app.api import conversations as conv_api
from app.auth import deps
from app.auth.deps import CurrentUser, get_current_user

client = TestClient(main.app)


def _clear_overrides():
    main.app.dependency_overrides.clear()


# -------------------------------------------------------------------------
# 1. Authentication (401 Unauthorized)
# -------------------------------------------------------------------------
def test_missing_bearer_token_returns_401():
    _clear_overrides()
    res = client.get("/api/v1/auth/me")
    assert res.status_code == 401
    assert "missing" in res.json()["detail"].lower()


def test_invalid_bearer_token_returns_401(monkeypatch):
    _clear_overrides()

    def fail_get_user(token):
        raise ValueError("Invalid JWT")

    monkeypatch.setattr(deps.supabase.auth, "get_user", fail_get_user)

    res = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": "Bearer totally-fake-token"},
    )
    assert res.status_code == 401
    assert "invalid" in res.json()["detail"].lower()


def test_chat_requires_authentication():
    _clear_overrides()
    res = client.post("/api/v1/chat", json={"query": "What is leave policy?"})
    assert res.status_code == 401


# -------------------------------------------------------------------------
# 2. Authorization / RBAC (403 Forbidden)
# -------------------------------------------------------------------------
def test_employee_blocked_from_admin_create_user():
    employee = CurrentUser(
        user_id="user-emp-1",
        email="emp@company.com",
        role="employee",
        department="HR",
    )
    main.app.dependency_overrides[get_current_user] = lambda: employee
    try:
        res = client.post(
            "/api/v1/auth/users",
            json={
                "email": "newbie@company.com",
                "password": "StrongPassword123!",
                "full_name": "New Hire",
                "role": "employee",
                "department": "HR",
            },
        )
        assert res.status_code == 403
        assert "insufficient permissions" in res.json()["detail"].lower()
    finally:
        _clear_overrides()


def test_employee_can_access_auth_me():
    employee = CurrentUser(
        user_id="user-emp-1",
        email="emp@company.com",
        role="employee",
        department="HR",
    )
    main.app.dependency_overrides[get_current_user] = lambda: employee
    try:
        res = client.get("/api/v1/auth/me")
        assert res.status_code == 200
        data = res.json()
        assert data["role"] == "employee"
        assert data["department"] == "HR"
    finally:
        _clear_overrides()


# -------------------------------------------------------------------------
# 3. Cross-user Conversation Isolation (404 Not Found)
# -------------------------------------------------------------------------
class FakeSupabaseEmptyTable:
    """Simulates Postgres returning 0 rows when user_id doesn't own the conversation."""

    def select(self, *args, **kwargs):
        return self

    def delete(self, *args, **kwargs):
        return self

    def eq(self, *args, **kwargs):
        return self

    def limit(self, *args, **kwargs):
        return self

    def execute(self):
        return SimpleNamespace(data=[])


def test_user_cannot_read_another_users_conversation_messages(monkeypatch):
    user_b = CurrentUser(
        user_id="user-b-id",
        email="userb@company.com",
        role="employee",
        department="Finance",
    )
    main.app.dependency_overrides[get_current_user] = lambda: user_b
    monkeypatch.setattr(
        conv_api.supabase, "table", lambda name: FakeSupabaseEmptyTable()
    )
    try:
        res = client.get("/api/v1/conversations/user-a-conv-123/messages")
        assert res.status_code == 404
        assert "not found" in res.json()["detail"].lower()
    finally:
        _clear_overrides()


def test_user_cannot_delete_another_users_conversation(monkeypatch):
    user_b = CurrentUser(
        user_id="user-b-id",
        email="userb@company.com",
        role="employee",
        department="Finance",
    )
    main.app.dependency_overrides[get_current_user] = lambda: user_b
    monkeypatch.setattr(
        conv_api.supabase, "table", lambda name: FakeSupabaseEmptyTable()
    )
    try:
        res = client.delete("/api/v1/conversations/user-a-conv-123")
        assert res.status_code == 404
        assert "not found" in res.json()["detail"].lower()
    finally:
        _clear_overrides()