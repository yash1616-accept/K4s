from getpass import getpass

from app.db.session import SessionLocal
from app.schemas.auth import UserCreate
from app.services.auth_service import create_user


def main():

    username = input("Admin username: ")
    email = input("Admin email: ")
    password = getpass("Admin password: ")

    data = UserCreate(
        username=username,
        email=email,
        password=password,
        role="admin"
    )

    with SessionLocal() as db:

        user = create_user(db, data)

        print(
            f"Administrator created: {user.username}"
        )


if __name__ == "__main__":
    main()