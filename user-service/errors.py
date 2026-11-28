"""Error answers that cannot themselves fail.

FastAPI's own 422 handler echoes the rejected input back as UTF-8 JSON, and a
lone surrogate in it ("\\ud800" is valid JSON) made that encoding crash into
a 500. These handlers encode with ensure_ascii, which escapes it instead.
"""
import json

from fastapi import FastAPI, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import Response
from sqlalchemy.exc import DataError


def safe_json(status_code: int, content) -> Response:
    body = json.dumps(jsonable_encoder(content), ensure_ascii=True)
    return Response(body, status_code=status_code, media_type="application/json")


async def validation_error(_request: Request, exc: RequestValidationError) -> Response:
    return safe_json(422, {"detail": exc.errors()})


async def database_refused_input(_request: Request, _exc: DataError) -> Response:
    # Last line of defence: a value the schemas let through but Postgres
    # refuses (out of range, not encodable) is the client's error, not ours.
    return safe_json(400, {"detail": "Invalid input"})


def install(app: FastAPI) -> None:
    app.add_exception_handler(RequestValidationError, validation_error)
    app.add_exception_handler(DataError, database_refused_input)
