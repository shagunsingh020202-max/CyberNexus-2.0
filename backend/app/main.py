"""CYBERNEXUS 2.0 API. Run from the project root:
    uvicorn backend.app.main:app --reload --port 8000
Interactive API docs: http://127.0.0.1:8000/docs"""
from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .core.config import ensure_dirs, get_settings
from .core.db import init_db
from .routers import datasets, health, incidents, investigate, model, predict, reports, stats
from .services import datasets as ds_service

DESCRIPTION = """Explainable AI-driven network threat detection and cyber threat intelligence platform.

**Data notice:** the bundled dataset is *synthetic demonstration data*. Any metric computed from it
describes that generated data only, never real-world detection performance."""


@asynccontextmanager
async def lifespan(app: FastAPI):
    ensure_dirs()
    init_db()
    ds_service.ensure_demo_dataset()
    yield
def create_app() -> FastAPI:
    app = FastAPI(title="CYBERNEXUS 2.0 API", version="2.0.0", description=DESCRIPTION, lifespan=lifespan)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=[
            "https://cyber-nexus-2-0.vercel.app",
            "http://localhost:5173",
            "http://127.0.0.1:5173",
        ],
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    for r in (health, datasets, model, predict, stats, incidents, investigate, reports):
        app.include_router(r.router, prefix="/api")

    @app.exception_handler(RequestValidationError)
    async def validation_handler(request: Request, exc: RequestValidationError):
        errs = [{"field": ".".join(str(p) for p in e["loc"][1:]) or str(e["loc"][0]), "message": e["msg"]} for e in exc.errors()]
        return JSONResponse(status_code=422, content={"detail": {"message": "Request validation failed.", "errors": errs}})

    return app


app = create_app()
