"""Create a private .env locally without echoing or logging the key."""

import os
import sys
from getpass import getpass
from pathlib import Path


def main():
    if not sys.stdin.isatty():
        raise SystemExit("Run this command in your own interactive terminal.")
    path = Path(__file__).resolve().parent / ".env"
    if path.exists():
        raise SystemExit(
            "An .env file already exists. Edit SUBQ_API_KEY there and keep it private."
        )
    secret = getpass("SubQ API key (hidden): ").strip()
    if not secret or not secret.isascii() or any(c.isspace() for c in secret):
        raise SystemExit("No valid key entered. Nothing written.")
    with os.fdopen(
        os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w"
    ) as f:
        f.write("SUBQ_API_KEY=" + secret + "\n")
    print("Saved locally. The server will pick it up on the next request.")


if __name__ == "__main__":
    main()
