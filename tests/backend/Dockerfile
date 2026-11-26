FROM python:3.12-slim
RUN pip install --no-cache-dir pytest==8.3.4 pytest-timeout==2.3.1 httpx==0.28.1 "psycopg[binary]==3.2.3" pillow==11.0.0
WORKDIR /repo/tests/backend
ENTRYPOINT ["python", "-m", "pytest"]
