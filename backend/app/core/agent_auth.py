from datetime import datetime, timezone
import hashlib

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models.cluster import AgentCredential, Cluster

agent_bearer_scheme = HTTPBearer(auto_error=False)


def hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def ensure_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def get_current_agent_cluster(
    credentials: HTTPAuthorizationCredentials | None = Depends(agent_bearer_scheme),
    db: Session = Depends(get_db),
) -> Cluster:
    auth_error = HTTPException(
        status_code=401,
        detail="Invalid, expired, or revoked agent credential",
        headers={"WWW-Authenticate": "Bearer"},
    )
    if not credentials or not credentials.credentials:
        raise auth_error

    token_hash = hash_token(credentials.credentials)
    cred = db.scalar(
        select(AgentCredential).where(AgentCredential.token_hash == token_hash)
    )
    if not cred or not cred.is_active or cred.revoked_at is not None:
        raise auth_error

    now = datetime.now(timezone.utc)
    expires_at = ensure_utc(cred.expires_at)
    if expires_at is not None and expires_at <= now:
        raise auth_error

    cluster = db.get(Cluster, cred.cluster_id)
    if not cluster or cluster.status == "revoked":
        raise auth_error

    cred.last_used_at = now
    db.commit()
    return cluster
