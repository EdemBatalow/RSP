"""Create local .env files from their templates without overwriting existing ones.

- backend/.env — local run of the backend (python -m app), random SECRET_KEY;
- .env         — Docker Compose, random DB_PASSWORD and SECRET_KEY.

Secrets are written to the files only and never printed.
"""

from pathlib import Path
import secrets
import string

ROOT = Path(__file__).resolve().parents[1]


def random_password(length: int = 32) -> str:
    # Letters and digits only: the password is embedded in the migrate service URL.
    alphabet = string.ascii_letters + string.digits
    return "".join(secrets.choice(alphabet) for _ in range(length))


def create_env(directory: Path, replacements: dict[str, str]) -> None:
    destination = directory / ".env"
    label = destination.relative_to(ROOT).as_posix()
    if destination.exists():
        print(f"{label} already exists; settings preserved.")
        return
    lines = (directory / ".env.example").read_text(encoding="utf-8").splitlines(keepends=True)
    for index, line in enumerate(lines):
        name = line.split("=", 1)[0]
        if "=" in line and not line.startswith("#") and name in replacements:
            lines[index] = f"{name}={replacements[name]}\n"
    with destination.open("x", encoding="utf-8") as output:
        output.writelines(lines)
    print(f"Created {label} with random secrets.")


def main() -> None:
    create_env(ROOT / "backend", {"SECRET_KEY": secrets.token_urlsafe(48)})
    create_env(ROOT, {"DB_PASSWORD": random_password(), "SECRET_KEY": secrets.token_urlsafe(48)})


if __name__ == "__main__":
    main()
