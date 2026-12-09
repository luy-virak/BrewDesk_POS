import glob
import hmac
import json
import logging
import os
from dataclasses import dataclass
from typing import Optional

import firebase_admin
from dotenv import load_dotenv
from fastapi import Depends, Header, HTTPException, Request, status
from firebase_admin import auth as firebase_auth
from firebase_admin import credentials
from sqlalchemy.orm import Session

from database import get_db

logger = logging.getLogger("brewdesk.auth")

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
load_dotenv(os.path.join(BASE_DIR, ".env"))

DEFAULT_KEY_PATH = os.path.join(BASE_DIR, "firebase-key.json")
_auto_keys = glob.glob(os.path.join(BASE_DIR, "*firebase-adminsdk*.json"))
FALLBACK_KEY_PATH = _auto_keys[0] if _auto_keys else DEFAULT_KEY_PATH
FIREBASE_CREDENTIALS_PATH = os.getenv("FIREBASE_CREDENTIALS_PATH", FALLBACK_KEY_PATH)
if not os.path.isabs(FIREBASE_CREDENTIALS_PATH):
    FIREBASE_CREDENTIALS_PATH = os.path.normpath(
        os.path.join(BASE_DIR, FIREBASE_CREDENTIALS_PATH)
    )
FIREBASE_SERVICE_ACCOUNT_JSON = os.getenv("FIREBASE_SERVICE_ACCOUNT_JSON", "").strip()

_firebase_initialized = False

try:
    if firebase_admin._apps:
        _firebase_initialized = True
    elif FIREBASE_SERVICE_ACCOUNT_JSON:
        cred_dict = json.loads(FIREBASE_SERVICE_ACCOUNT_JSON)
        cred = credentials.Certificate(cred_dict)
        firebase_admin.initialize_app(cred)
        _firebase_initialized = True
        logger.info("Firebase Admin SDK initialized from FIREBASE_SERVICE_ACCOUNT_JSON")
    elif os.path.isfile(FIREBASE_CREDENTIALS_PATH):
        cred = credentials.Certificate(FIREBASE_CREDENTIALS_PATH)
        firebase_admin.initialize_app(cred)
        _firebase_initialized = True
        logger.info("Firebase Admin SDK initialized from %s", FIREBASE_CREDENTIALS_PATH)
    elif os.getenv("GOOGLE_APPLICATION_CREDENTIALS") and os.path.isfile(
        os.environ["GOOGLE_APPLICATION_CREDENTIALS"]
    ):
        firebase_admin.initialize_app()
        _firebase_initialized = True
        logger.info("Firebase Admin SDK initialized via GOOGLE_APPLICATION_CREDENTIALS")
    else:
        logger.warning(
            "Firebase Admin SDK is not configured yet. Place your service account key at %s "
            "or set FIREBASE_SERVICE_ACCOUNT_JSON in backend/.env.",
            FIREBASE_CREDENTIALS_PATH,
        )
except Exception as exc:
    logger.error("Failed to initialize Firebase Admin SDK: %s", exc)


@dataclass
class OwnerIdentity:
    uid: str
    contact: str
    provider: str = "firebase"


def get_current_owner(
    authorization: Optional[str] = Header(default=None),
) -> OwnerIdentity:
    if not _firebase_initialized:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Backend Firebase Admin SDK is not configured. Place your Firebase "
                "Service Account JSON at backend/firebase-key.json and restart the server."
            ),
        )

    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or invalid Authorization Bearer header.",
        )

    id_token = authorization.removeprefix("Bearer ").strip()
    if not id_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Empty Firebase ID token.",
        )

    try:
        decoded = firebase_auth.verify_id_token(id_token, clock_skew_seconds=60)
        uid = decoded.get("uid")
        if not uid:
            raise ValueError("Firebase token missing uid claim")
        contact = (
            decoded.get("email")
            or decoded.get("phone_number")
            or uid
        )
        sign_in_provider = (
            decoded.get("firebase", {}).get("sign_in_provider", "firebase")
        )
        return OwnerIdentity(uid=uid, contact=contact, provider=sign_in_provider)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Invalid or expired Firebase ID token: {exc}",
        ) from exc


def is_super_admin_uid(uid: str) -> bool:
    """Constant-time check whether a Firebase UID matches the developer SUPER_ADMIN_UID."""
    expected_uid = os.getenv("SUPER_ADMIN_UID", "").strip()
    if not expected_uid or not uid:
        return False
    return hmac.compare_digest(uid.strip(), expected_uid)


def is_super_admin_email(email: Optional[str]) -> bool:
    """Constant-time check whether a verified email matches SUPER_ADMIN_EMAIL."""
    expected_email = os.getenv("SUPER_ADMIN_EMAIL", "luyvireak@gmail.com").strip().lower()
    if not expected_email or not email:
        return False
    return hmac.compare_digest(email.strip().lower(), expected_email)


def _log_unauthorized_admin_attempt(
    db: Session, request: Request, actor: str, reason: str
) -> None:
    try:
        from models import AdminAuditLog

        entry = AdminAuditLog(
            event_type="Error",
            actor_contact=actor,
            shop_name="Super Admin Gate",
            details=f"Blocked unauthorized Super Admin access to {request.method} {request.url.path} ({reason})",
        )
        db.add(entry)
        db.commit()
    except Exception:
        db.rollback()


def get_super_admin(
    request: Request,
    authorization: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
) -> OwnerIdentity:
    """
    Strict developer-only Super Admin verification:
    1. Valid, non-revoked Firebase ID token (check_revoked=True)
    2. Exact constant-time UID match against SUPER_ADMIN_UID
    3. Exact constant-time verified email match against SUPER_ADMIN_EMAIL
    4. Logs any unauthorized attempt to admin_audit_logs
    """
    if not _firebase_initialized:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Backend Firebase Admin SDK is not configured.",
        )

    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
        )

    id_token = authorization.removeprefix("Bearer ").strip()
    if not id_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
        )

    try:
        decoded = firebase_auth.verify_id_token(
            id_token, check_revoked=True, clock_skew_seconds=60
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid, expired, or revoked authentication session.",
        ) from exc

    uid = decoded.get("uid") or ""
    email = decoded.get("email") or ""
    email_verified = bool(decoded.get("email_verified", False))
    contact = email or decoded.get("phone_number") or uid
    sign_in_provider = decoded.get("firebase", {}).get("sign_in_provider", "firebase")

    if not is_super_admin_uid(uid):
        _log_unauthorized_admin_attempt(db, request, contact, "UID mismatch")
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Forbidden.",
        )

    if not is_super_admin_email(email) or not email_verified:
        _log_unauthorized_admin_attempt(
            db, request, contact, "Unverified or mismatched Super Admin email"
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Forbidden.",
        )

    return OwnerIdentity(uid=uid, contact=contact, provider=sign_in_provider)
