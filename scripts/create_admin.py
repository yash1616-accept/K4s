"""Bootstrap an initial administrator user for KubeDeploy."""

import argparse
import os
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1] / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from sqlalchemy import select  # noqa: E402

from app.core.security import hash_password  # noqa: E402
from app.db.session import SessionLocal  # noqa: E402
from app.models.user import User  # noqa: E402


def ensure_admin(username: str, email: str, password: str) -> None:
    if len(password) < 12:
        raise ValueError("Admin password must be at least 12 characters long.")

    db = SessionLocal()
    try:
        existing = db.scalar(
            select(User).where(
                (User.username == username) | (User.email == email)
            )
        )
        if existing:
            print(f"Admin user already exists: {existing.username} (id={existing.id})")
            return

        admin = User(
            username=username,
            email=email,
            hashed_password=hash_password(password),
            role="admin",
            is_active=True,
        )
        db.add(admin)
        db.commit()
        db.refresh(admin)
        print(f"Created admin user: {admin.username} (id={admin.id})")
    finally:
        db.close()


def main() -> None:
    parser = argparse.ArgumentParser(description="Create initial KubeDeploy admin user")
    parser.add_argument("--username", default=os.getenv("ADMIN_USERNAME", ""))
    parser.add_argument("--email", default=os.getenv("ADMIN_EMAIL", ""))
    parser.add_argument("--password", default=os.getenv("ADMIN_PASSWORD", ""))
    args = parser.parse_args()

    if not args.username or not args.email or not args.password:
        raise SystemExit(
            "Provide --username, --email, and --password (min 12 characters)."
        )

    ensure_admin(args.username, args.email, args.password)


if __name__ == "__main__":
    main()
