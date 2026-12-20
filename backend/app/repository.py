"""
Reads a user's attempts from Supabase (PostgREST).

SECURITY MODEL: every request is made with the project's public anon key plus the
CALLER'S OWN access token.  Postgres Row Level Security (`user_id = auth.uid()`)
therefore decides what comes back, so this service can never read another user's
rows even if it has a bug, and it holds no secret that could leak.
"""
from __future__ import annotations

import logging
import re
from dataclasses import dataclass

import httpx

from .config import Settings

log = logging.getLogger("engboo.repository")


class Unauthorized(Exception):
    """Supabase rejected the caller's token (missing, malformed, expired, bad signature)."""


class UpstreamError(Exception):
    """Supabase was unreachable or returned an unexpected error."""


@dataclass(frozen=True)
class GameAttempts:
    rows_newest_first: list[dict]   # at most `limit` rows
    total: int                      # all stored attempts for this user+game


_RANGE = re.compile(r"/(\d+)$")


class AttemptsRepository:
    def __init__(self, settings: Settings, http: httpx.AsyncClient):
        self._s = settings
        self._http = http

    async def recent_attempts(self, token: str, username: str, game: str, limit: int) -> GameAttempts:
        headers = {
            "apikey": self._s.supabase_anon_key,
            "Authorization": f"Bearer {token}",
            "Prefer": "count=exact",
            "Accept": "application/json",
        }
        params = {
            "select": "correct_answers,total_questions,accuracy,played_at",
            "username": f"eq.{username}",     # httpx URL-encodes this safely
            "game": f"eq.{game}",
            "order": "played_at.desc,id.desc",
            "limit": str(limit),
        }
        try:
            resp = await self._http.get(f"{self._s.supabase_url}/rest/v1/game_attempts",
                                        headers=headers, params=params)
        except httpx.HTTPError as exc:
            log.error("Supabase unreachable: %s", type(exc).__name__)
            raise UpstreamError("Supabase unreachable") from exc

        if resp.status_code in (401, 403):
            raise Unauthorized(resp.status_code)
        if resp.status_code >= 400:
            # Body can name tables/columns; keep it in server logs only.
            log.error("Supabase error %s: %s", resp.status_code, resp.text[:300])
            raise UpstreamError(f"Supabase returned {resp.status_code}")

        try:
            rows = resp.json()
        except ValueError as exc:
            raise UpstreamError("Supabase returned invalid JSON") from exc
        if not isinstance(rows, list):
            raise UpstreamError("Unexpected Supabase response shape")

        m = _RANGE.search(resp.headers.get("content-range", ""))
        total = int(m.group(1)) if m else len(rows)
        return GameAttempts(rows, max(total, len(rows)))
