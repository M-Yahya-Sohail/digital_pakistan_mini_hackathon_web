"""Create local credentials once. Never overwrite an existing environment."""
import os
import secrets
from pathlib import Path

files = [Path("local.ps1"), Path("local.sh")]
if any(p.exists() for p in files):
    raise SystemExit("Local settings already exist. Reuse them to keep the same database password.")
values = {"PGPASSWORD": secrets.token_urlsafe(30), "DJANGO_SECRET_KEY": secrets.token_urlsafe(52),
          "PGHOST":"127.0.0.1", "PGUSER":"market", "PGDATABASE":"market", "PGPORT":"55432", "DJANGO_DEMO":"1"}
for path, prefix in zip(files, ["$env:", "export "]):
    with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w") as f:
        for name, value in values.items():
            f.write(f"{prefix}{name}='{value}'\n")
print("Local settings created. Keep local.ps1 and local.sh private.")
