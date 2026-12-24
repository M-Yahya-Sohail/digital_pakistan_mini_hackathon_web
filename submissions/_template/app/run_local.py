"""Launch the local demo with Docker Compose PostgreSQL and a private Python environment."""

from pathlib import Path
import os, sys, subprocess, shutil, venv, shlex

root = Path(__file__).resolve().parent
os.chdir(root / "backend")
args = sys.argv[1:]
if sys.version_info < (3, 12):
    raise SystemExit("Please use Python 3.12 or newer.")


def run(*command):
    subprocess.run([str(x) for x in command], check=True)


def main():
    if args not in ([], ["--test"], ["--stop"], ["--existing-postgres"]):
        raise SystemExit("Use run_local.py [--test | --stop | --existing-postgres]")
    existing = args == ["--existing-postgres"]
    os.environ["DJANGO_SETTINGS_MODULE"] = "config.settings"
    if existing:
        if (
            os.getenv("PGHOST") not in ("127.0.0.1", "localhost")
            or os.getenv("DJANGO_DEMO") != "1"
            or not all(
                os.getenv(x)
                for x in (
                    "PGPASSWORD",
                    "PGPORT",
                    "PGDATABASE",
                    "PGUSER",
                    "DJANGO_SECRET_KEY",
                )
            )
        ):
            raise SystemExit("Set local demo PostgreSQL variables first. See README.")
    else:
        if not shutil.which("docker"):
            raise SystemExit(
                "Install and start Docker Desktop with Compose, then retry."
            )
        if not Path("local.sh").exists():
            run(sys.executable, "local_env.py")
        for line in Path("local.sh").read_text().splitlines():
            prefix, pair = shlex.split(line)
            name, value = pair.split("=", 1)
            if prefix != "export" or name not in (
                "PGPASSWORD",
                "PGUSER",
                "PGDATABASE",
                "PGPORT",
                "PGHOST",
                "DJANGO_SECRET_KEY",
                "DJANGO_DEMO",
            ):
                raise SystemExit(
                    "Unexpected local configuration. Check backend/local.sh."
                )
            os.environ[name] = value
        if os.getenv("PGHOST") != "127.0.0.1" or os.getenv("DJANGO_DEMO") != "1":
            raise SystemExit("Use only a local demo database.")
        compose = ["docker", "compose", "-p", "spi_market_demo"]
        if args == ["--stop"]:
            run(*compose, "stop")
            return
        run(*compose, "up", "-d", "--wait")
    env = Path(".venv")
    py = env / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    if not py.exists():
        venv.create(env, with_pip=True)
    req = "requirements-test.txt" if args == ["--test"] else "requirements.txt"
    run(py, "-m", "pip", "install", "--disable-pip-version-check", "-q", "-r", req)
    if args == ["--test"]:
        run(py, "manage.py", "test")
        return
    run(py, "manage.py", "migrate", "--noinput")
    run(py, "manage.py", "ensure_demo")
    run(py, "manage.py", "expire_orders")
    print(
        "Open http://127.0.0.1:8000/ when the server starts. Keep the first-run credentials private. Press Ctrl+C to stop.",
        flush=True,
    )
    run(py, "manage.py", "runserver", "127.0.0.1:8000", "--noreload")


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
    except subprocess.CalledProcessError as e:
        raise SystemExit(f"Setup stopped (exit {e.returncode}). See the error above.")
