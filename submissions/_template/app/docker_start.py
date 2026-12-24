"""Local Docker Desktop entry point. Keep private keys outside the image."""
from pathlib import Path
import os
import subprocess
import sys


def main():
    keys = Path(os.getenv("MARKET_KEYS", "/keys"))
    for variable, name in (("PGPASSWORD", "pg"), ("DJANGO_SECRET_KEY", "django")):
        os.environ[variable] = (keys / name).read_text(encoding="ascii").strip()
    manage = [sys.executable, "manage.py"]
    if sys.argv[1:]:
        os.execv(sys.executable, manage + sys.argv[1:])
    subprocess.run(manage + ["migrate", "--noinput"], check=True)
    subprocess.run(manage + ["expire_orders"], check=True)
    os.execv(sys.executable, manage + ["runserver", "0.0.0.0:8000", "--noreload"])


if __name__ == "__main__":
    main()
