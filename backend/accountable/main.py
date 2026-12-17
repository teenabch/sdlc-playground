"""The FastAPI app: security checks, startup, and one router per business area."""

import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.middleware.trustedhost import TrustedHostMiddleware
from starlette.types import ASGIApp, Receive, Scope, Send

from accountable import db
from accountable.crm import tables  # noqa: F401  (adds the CRM's tables to the shared metadata)
from accountable.crm.routers import router as crm_router
from accountable.crm.routers import testing as crm_testing
from accountable.crm.sample_data import fill_sample
from accountable.crm.schemas import FieldErrors, error_body, field_errors

ALLOWED_HOSTS = ["localhost", "127.0.0.1"]
BODY_METHODS = {"POST", "PUT", "PATCH"}


class JsonOnlyMiddleware:
    """Refuses request bodies that aren't JSON (spec D12).

    A page on another site can send a form or a text/plain body without a CORS
    preflight. Requiring JSON means any cross-site write needs a preflight, which
    the API never approves, because it sends no CORS headers.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and scope["method"] in BODY_METHODS:
            content_type = ""
            for name, value in scope["headers"]:
                if name == b"content-type":
                    content_type = value.decode("latin-1").split(";")[0].strip().lower()
            if content_type != "application/json":
                await send(
                    {
                        "type": "http.response.start",
                        "status": 415,
                        "headers": [(b"content-type", b"application/json")],
                    }
                )
                await send(
                    {"type": "http.response.body", "body": b'{"detail":"Send the request body as JSON."}'}
                )
                return
        await self.app(scope, receive, send)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    # A bare `cli serve` also works: a new database is built and filled, an old one migrated.
    path = db.db_path()
    db.ensure_database(path, fill_sample)
    app.state.engine = db.make_engine(path)
    try:
        yield
    finally:
        app.state.engine.dispose()


async def on_validation_error(_request: Request, exc: RequestValidationError) -> JSONResponse:
    errors = field_errors(exc)
    if errors is None:
        return JSONResponse({"detail": "Send the request body as a JSON object."}, status_code=422)
    return JSONResponse(error_body(errors), status_code=422)


async def on_field_errors(_request: Request, exc: FieldErrors) -> JSONResponse:
    return JSONResponse(error_body(exc.errors), status_code=422)


def create_app() -> FastAPI:
    # No docs pages: they load scripts from a CDN, and the app loads nothing from outside.
    app = FastAPI(title="Accountable", docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan)
    # Added last runs first: the host check comes before anything else.
    app.add_middleware(JsonOnlyMiddleware)
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=ALLOWED_HOSTS)
    # A 422 reply has a message for each field, as {"detail", "errors": {field: message}}.
    app.add_exception_handler(RequestValidationError, on_validation_error)
    app.add_exception_handler(FieldErrors, on_field_errors)
    app.include_router(crm_router, prefix="/api")
    if os.environ.get("ACCOUNTABLE_TEST") == "1":
        # Only for the end-to-end tests, which run on a database of their own.
        app.include_router(crm_testing.router, prefix="/api")
    return app
