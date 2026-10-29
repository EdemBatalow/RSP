"""Create a local .env from its template without overwriting existing settings."""

from pathlib import Path
import secrets

ROOT = Path(__file__).resolve().parents[1]


def main() -> None:
    destination = ROOT / "backend" / ".env"
    if destination.exists():
        print("backend/.env already exists; settings preserved.")
        return
    template = (ROOT / "backend" / ".env.example").read_text(encoding="utf-8")
    content = template.replace("SECRET_KEY=\n", f"SECRET_KEY={secrets.token_urlsafe(48)}\n")
    with destination.open("x", encoding="utf-8") as output:
        output.write(content)
    print("Created backend/.env with a random local secret.")


if __name__ == "__main__":
    main()
