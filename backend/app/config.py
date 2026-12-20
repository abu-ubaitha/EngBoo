"""Environment-driven settings. Nothing secret is required or logged."""
from __future__ import annotations

import os
from dataclasses import dataclass, field


class ConfigError(RuntimeError):
    pass


def _float(name: str, default: float, lo: float, hi: float) -> float:
    raw = os.getenv(name)
    if raw is None or raw.strip() == "":
        return default
    try:
        value = float(raw)
    except ValueError as exc:
        raise ConfigError(f"{name} must be a number, got {raw!r}") from exc
    if not lo <= value <= hi:
        raise ConfigError(f"{name} must be between {lo} and {hi}, got {value}")
    return value


def _int(name: str, default: int, lo: int, hi: int) -> int:
    return int(_float(name, default, lo, hi))


@dataclass(frozen=True)
class Settings:
    supabase_url: str
    supabase_anon_key: str
    allowed_origins: list[str] = field(default_factory=list)
    accuracy_threshold: float = 70.0
    recent_attempts_window: int = 5
    spelling_course_url: str | None = None
    grammar_course_url: str | None = None

    @classmethod
    def from_env(cls) -> "Settings":
        url = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
        key = os.getenv("SUPABASE_ANON_KEY", "").strip()
        if not url or not key:
            raise ConfigError("SUPABASE_URL and SUPABASE_ANON_KEY must be set")
        origins = [o.strip().rstrip("/") for o in os.getenv("ALLOWED_ORIGINS", "").split(",") if o.strip()]
        return cls(
            supabase_url=url,
            supabase_anon_key=key,
            allowed_origins=origins,
            accuracy_threshold=_float("ACCURACY_THRESHOLD", 70.0, 0.0, 100.0),
            recent_attempts_window=_int("RECENT_ATTEMPTS_WINDOW", 5, 1, 50),
            spelling_course_url=os.getenv("SPELLING_COURSE_URL", "").strip() or None,
            grammar_course_url=os.getenv("GRAMMAR_COURSE_URL", "").strip() or None,
        )
