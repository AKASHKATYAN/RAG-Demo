from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, EmailStr

from app.auth.deps import CurrentUser, get_current_user, require_role
from app.db.supabase import supabase
from app.logger import logger

router = APIRouter(prefix="/api/v1/auth", tags=["Auth"])


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class AdminCreateUserRequest(BaseModel):
    email: EmailStr
    password: str
    full_name: str = ""
    role: str = "employee"      # employee | manager | admin
    department: str = "ALL"


@router.post("/login")
def login(req: LoginRequest):
    try:
        res = supabase.auth.sign_in_with_password(
            {"email": req.email, "password": req.password}
        )
        if not res.session or not res.user:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid email or password.",
            )
        return {
            "access_token": res.session.access_token,
            "refresh_token": res.session.refresh_token,
            "token_type": "bearer",
            "user": {"id": str(res.user.id), "email": res.user.email},
        }
    except HTTPException:
        raise
    except Exception as exc:
        logger.warning(f"Login failed for {req.email}: {exc}")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )


@router.post("/users", status_code=status.HTTP_201_CREATED)
def admin_create_user(
    req: AdminCreateUserRequest,
    current_admin: CurrentUser = Depends(require_role("admin")),
):
    """Admin-only endpoint to provision a new user with RBAC role & department."""
    role = req.role.lower()
    if role not in {"employee", "manager", "admin"}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="role must be one of: employee, manager, admin",
        )

    try:
        # 1. Create auth user (auto-confirmed so they can log in immediately)
        res = supabase.auth.admin.create_user(
            {
                "email": req.email,
                "password": req.password,
                "email_confirm": True,
                "user_metadata": {"full_name": req.full_name},
            }
        )
        user_id = str(res.user.id)

        # 2. Set their exact RBAC role & department in public.profiles
        # (Our DB trigger already created the row with default 'employee'/'ALL')
        supabase.table("profiles").update(
            {
                "role": role,
                "department": req.department.upper(),
                "full_name": req.full_name,
            }
        ).eq("id", user_id).execute()

        logger.info(
            f"Admin {current_admin.email} created user {req.email} | role={role} | dept={req.department}"
        )
        return {
            "user_id": user_id,
            "email": req.email,
            "full_name": req.full_name,
            "role": role,
            "department": req.department.upper(),
        }
    except Exception as exc:
        logger.warning(f"Admin user creation failed for {req.email}: {exc}")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        )


@router.get("/me")
def me(current_user: CurrentUser = Depends(get_current_user)):
    return {
        "user_id": current_user.user_id,
        "email": current_user.email,
        "role": current_user.role,
        "department": current_user.department,
    }


@router.post("/logout")
def logout():
    try:
        supabase.auth.sign_out()
    except Exception as exc:
        logger.warning(f"Logout warning: {exc}")
    return {"message": "Logged out successfully."}