FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg curl && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir libtorrent==2.1.1 starlette==0.41.3 uvicorn==0.32.1 python-multipart==0.0.20
WORKDIR /srv
COPY catalog.py make_fixtures.py ./
RUN python make_fixtures.py
COPY app.py ./
HEALTHCHECK --interval=3s --timeout=3s --retries=40 CMD curl -fsS -H 'Host: fakenet' http://127.0.0.1/__qa/health || exit 1
CMD ["python", "app.py"]
