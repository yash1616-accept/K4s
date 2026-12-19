"""Cross-platform CLI inside the backend image to bootstrap an initial admin user."""

import argparse
import os

from sqlalchemy import func, select

from app.core.security import hash_password
from app.db.session import SessionLocal
from app.models.user import User


def main() -> None:
    parser = argparse.ArgumentParser(description="Initialize first KubeDeploy admin user")
    parser.add_argument("--username", default=os.getenv("ADMIN_USERNAME", ""))
    parser.add_argument("--email", default=os.getenv("ADMIN_EMAIL", ""))
    parser.add_argument("--password", default=os.getenv("ADMIN_PASSWORD", ""))
    parser.add_argument(
        "--if-empty",
        action="store_true",
        help="Only create the admin user when the users table has zero rows",
    )
    args = parser.parse_args()

    db = SessionLocal()
    try:
        total = int(db.scalar(select(func.count()).select_from(User)) or 0)
        if args.if_empty and total > 0:
            print(f"SKIP: {total} user(s) already exist")
            return

        if not args.username or not args.email:
            raise SystemExit("Provide --username and --email")
        if len(args.password) < 12:
            raise SystemExit("Admin password must be at least 12 characters")

        existing = db.scalar(
            select(User).where(
                (User.username == args.username) | (User.email == args.email)
            )
        )
        if existing:
            print(f"EXISTS: {existing.username} (id={existing.id})")
            return

        user = User(
            username=args.username,
            email=args.email,
            hashed_password=hash_password(args.password),
            role="admin",
            is_active=True,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        print(f"CREATED: {user.username} (id={user.id})")
    finally:
        db.close()


if __name__ == "__main__":
    main()
