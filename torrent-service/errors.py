"""A 422 answer that cannot itself fail.

FastAPI's own 422 handler echoes the rejected input back as UTF-8 JSON, and a
lone surrogate in it ("\\ud800" is valid JSON) made that encoding crash into
a 500. This handler encodes with ensure_ascii, which escapes it instead.
"""
import json

from fastapi import FastAPI, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import Response


async def validation_error(_request: Request, exc: RequestValidationError) -> Response:
    body = json.dumps(jsonable_encoder({"detail": exc.errors()}), ensure_ascii=True)
    return Response(body, status_code=422, media_type="application/json")


def install(app: FastAPI) -> None:
    app.add_exception_handler(RequestValidationError, validation_error)
