"""
EngBoo recommendation API.

    GET /api/recommendations?username=<local account name>
        Authorization: Bearer <Supabase access token of the signed-in browser session>

    GET /health
"""
from __future__ import annotations

import asyncio
import logging
import time
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Optional

import httpx
import jwt
from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware

from .config import Settings
from .recommender import (GRAMMAR, METHOD, SPELLING, SkillSummary, recommend, summarise_skill)
from .repository import AttemptsRepository, Unauthorized, UpstreamError

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("engboo.api")


def create_app(settings: Optional[Settings] = None) -> FastAPI:
    cfg = settings or Settings.from_env()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        app.state.http = httpx.AsyncClient(timeout=httpx.Timeout(10.0, connect=5.0))
        yield
        await app.state.http.aclose()

    app = FastAPI(title="EngBoo Recommendation API", version="1.0.0", lifespan=lifespan,
                  docs_url="/docs", redoc_url=None)
    app.state.settings = cfg

    app.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.allowed_origins,      # explicit list, never "*"
        allow_methods=["GET", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
        allow_credentials=False,                # bearer token, no cookies
        max_age=600,
    )

    def get_repo(request: Request) -> AttemptsRepository:
        return AttemptsRepository(cfg, request.app.state.http)

    def bearer_token(authorization: Optional[str] = Header(default=None)) -> str:
        """Advisory pre-check only. The signature is NOT verified here: Supabase verifies it
        when we forward the token, and Row Level Security then scopes every query to its owner."""
        if not authorization or not authorization.lower().startswith("bearer "):
            raise HTTPException(401, "Missing bearer token")
        token = authorization[7:].strip()
        try:
            claims = jwt.decode(token, options={"verify_signature": False, "verify_exp": False})
        except jwt.PyJWTError:
            raise HTTPException(401, "Malformed token")
        if claims.get("role") != "authenticated" or not claims.get("sub"):
            # Rejects the public anon key, which has role "anon" and identifies nobody.
            raise HTTPException(401, "A signed-in session is required")
        exp = claims.get("exp")
        if isinstance(exp, (int, float)) and exp < time.time():
            raise HTTPException(401, "Session expired")
        return token

    @app.get("/health")
    async def health():
        return {"status": "ok"}

    @app.get("/api/recommendations")
    async def recommendations(
        username: str = Query(..., min_length=1, max_length=64),
        token: str = Depends(bearer_token),
        repo: AttemptsRepository = Depends(get_repo),
    ):
        window = cfg.recent_attempts_window
        try:
            spell_data, spot_data = await asyncio.gather(
                repo.recent_attempts(token, username, SPELLING.game, window),
                repo.recent_attempts(token, username, GRAMMAR.game, window),
            )
        except Unauthorized:
            raise HTTPException(401, "Session rejected; please reload and try again")
        except UpstreamError:
            raise HTTPException(502, "Could not load your results right now. Please try again shortly.")

        spelling = summarise_skill(SPELLING, spell_data.rows_newest_first, spell_data.total,
                                   cfg.accuracy_threshold, window)
        grammar = summarise_skill(GRAMMAR, spot_data.rows_newest_first, spot_data.total,
                                  cfg.accuracy_threshold, window)
        result = recommend(spelling, grammar)

        course_urls = {SPELLING.course_id: cfg.spelling_course_url, GRAMMAR.course_id: cfg.grammar_course_url}
        return {
            "status": result.status,
            "method": METHOD,
            "threshold": cfg.accuracy_threshold,
            "window": window,
            "headline": result.headline,
            "message": result.message,
            "skills": {s.spec.skill: _skill_json(s) for s in (spelling, grammar)},
            "strengths": [s.skill for s in result.strengths],
            "weaknesses": [s.skill for s in result.weaknesses],
            "missing_games": [{"game": s.game, "label": s.game_label} for s in result.missing_games],
            "recommended_courses": [
                {"id": c.course_id, "title": c.course_title, "description": c.course_description,
                 "skill": c.skill, "url": course_urls[c.course_id]}
                for c in result.courses
            ],
            "generated_at": datetime.now(timezone.utc).isoformat(),
        }

    return app


def _skill_json(s: SkillSummary) -> dict:
    return {
        "skill": s.spec.skill,
        "game": s.spec.game,
        "game_label": s.spec.game_label,
        "attempted": s.attempted,
        "accuracy": s.accuracy,
        "latest_accuracy": s.latest_accuracy,
        "best_accuracy": s.best_accuracy,
        "meets_threshold": None if s.weak is None else (not s.weak),
        "attempts_total": s.attempts_total,
        "attempts_considered": s.attempts_considered,
        "correct": s.correct,
        "questions": s.questions,
    }
