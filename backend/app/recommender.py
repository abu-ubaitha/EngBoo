"""
EngBoo recommendation engine  --  method: "rule_based_v1".

THIS IS A TRANSPARENT RULE-BASED BASELINE, NOT A TRAINED MACHINE-LEARNING MODEL.
With one score pair per user there is nothing to train on yet, so the engine
computes each skill's accuracy from the user's own recorded attempts and applies
the threshold rules from the product brief.  It is pure (no I/O) so it is easy to
test, and `recommend()` is the single seam where a trained model can later replace
or complement the rules (the stored attempts already carry the features needed).

Accuracy for a skill = sum(correct answers) / sum(questions answered), pooled over
the user's most recent N attempts of that game.  Pooling weights every question
equally (a 40-question run counts for more than a 4-question run) and the window
lets recent improvement show up instead of being buried by old attempts.
"""
from __future__ import annotations

from dataclasses import dataclass
from fractions import Fraction
from typing import Iterable, Mapping, Optional

METHOD = "rule_based_v1"


@dataclass(frozen=True)
class SkillSpec:
    game: str            # DB value: 'spellbee' | 'spot'
    skill: str           # 'spelling' | 'grammar'
    game_label: str      # shown to the user
    course_id: str
    course_title: str
    course_description: str


SPELLING = SkillSpec(
    game="spellbee", skill="spelling", game_label="Spell Bee",
    course_id="spelling-course", course_title="Spelling Course",
    course_description="Build confident spelling with the words and patterns that trip learners up most.",
)
GRAMMAR = SkillSpec(
    game="spot", skill="grammar", game_label="Spot the Error",
    course_id="grammar-course", course_title="Grammar Course",
    course_description="Strengthen core English grammar: agreement, tenses and commonly confused words.",
)


@dataclass(frozen=True)
class SkillSummary:
    spec: SkillSpec
    attempts_total: int                 # every attempt the user has stored for this game
    attempts_considered: int            # attempts actually used (<= window, valid only)
    correct: int
    questions: int
    accuracy: Optional[float]           # % rounded to 1 dp; None if never played
    latest_accuracy: Optional[float]
    best_accuracy: Optional[float]
    weak: Optional[bool]                # None if never played

    @property
    def attempted(self) -> bool:
        return self.questions > 0


def _pct(correct: int, total: int) -> float:
    return round(correct * 100 / total, 1)


def _valid(row: Mapping) -> Optional[tuple[int, int]]:
    """Return (correct, total) for a usable attempt row, else None (incomplete/corrupt)."""
    try:
        correct, total = int(row["correct_answers"]), int(row["total_questions"])
    except (KeyError, TypeError, ValueError):
        return None
    if total <= 0 or correct < 0 or correct > total:
        return None
    return correct, total


def summarise_skill(
    spec: SkillSpec,
    recent_rows_newest_first: Iterable[Mapping],
    attempts_total: int,
    threshold: float,
    window: int,
) -> SkillSummary:
    usable = [v for v in (_valid(r) for r in recent_rows_newest_first) if v is not None][:window]
    correct = sum(c for c, _ in usable)
    questions = sum(t for _, t in usable)
    if not usable:
        return SkillSummary(spec, attempts_total, 0, 0, 0, None, None, None, None)
    # Exact rational comparison, so e.g. 7/10 vs a 70% threshold is never decided by float error.
    weak = Fraction(correct * 100, 1) < Fraction(str(threshold)) * questions
    return SkillSummary(
        spec=spec,
        attempts_total=attempts_total,
        attempts_considered=len(usable),
        correct=correct,
        questions=questions,
        accuracy=_pct(correct, questions),
        latest_accuracy=_pct(*usable[0]),
        best_accuracy=max(_pct(c, t) for c, t in usable),
        weak=weak,
    )


@dataclass(frozen=True)
class Recommendation:
    status: str                         # 'incomplete' | 'recommend' | 'all_good'
    headline: str
    message: str
    courses: list[SkillSpec]
    missing_games: list[SkillSpec]
    strengths: list[SkillSpec]
    weaknesses: list[SkillSpec]


def recommend(spelling: SkillSummary, grammar: SkillSummary) -> Recommendation:
    # Rule 0: both games must have been played before any recommendation is made.
    missing = [s.spec for s in (spelling, grammar) if not s.attempted]
    if missing:
        if len(missing) == 2:
            msg = "Play both Spell Bee and Spot the Error at least once to get your personalised recommendations."
        else:
            other = missing[0].game_label
            played = (spelling if spelling.attempted else grammar).spec.game_label
            msg = (f"You've played {played}. Complete {other} at least once as well "
                   f"to unlock your personalised recommendations.")
        return Recommendation("incomplete", "Finish both games to get recommendations", msg, [], missing, [], [])

    weak = [s.spec for s in (spelling, grammar) if s.weak]
    strong = [s.spec for s in (spelling, grammar) if not s.weak]

    if len(weak) == 2:
        return Recommendation(
            "recommend", "Work on both spelling and grammar",
            "Your performance indicates that you could benefit from improving both spelling and grammar.",
            weak, [], strong, weak)
    if weak and weak[0].skill == "spelling":
        return Recommendation(
            "recommend", "Start with the Spelling Course",
            "Your spelling performance needs improvement. We recommend starting the Spelling Course "
            "to strengthen your spelling skills.",
            weak, [], strong, weak)
    if weak:
        return Recommendation(
            "recommend", "Start with the Grammar Course",
            "Your grammar performance needs improvement. We recommend starting the Grammar Course "
            "to improve your understanding of English grammar.",
            weak, [], strong, weak)
    return Recommendation(
        "all_good", "You're on track",
        "Excellent work! You are performing well in both spelling and grammar. "
        "Keep practising to maintain your progress.",
        [], [], strong, [])
