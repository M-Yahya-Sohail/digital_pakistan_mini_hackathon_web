FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app/backend
COPY backend/requirements.txt .
RUN python -m pip install --disable-pip-version-check --no-cache-dir -r requirements.txt
COPY backend/ ./
COPY contracts/ /app/contracts/
COPY frontend/dist/ /app/frontend/dist/
COPY docker_start.py /app/docker_start.py
USER 10001:10001
CMD ["python", "/app/docker_start.py"]
