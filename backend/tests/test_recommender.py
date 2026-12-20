"""Rule tests: every scenario in the product brief, plus boundaries and bad data."""
import pytest

from app.recommender import GRAMMAR, SPELLING, recommend, summarise_skill


def row(correct, total):
    return {"correct_answers": correct, "total_questions": total}


def summary(spec, rows, threshold=70, window=5, total=None):
    return summarise_skill(spec, rows, total if total is not None else len(rows), threshold, window)


def rec(spell_rows, spot_rows, **kw):
    return recommend(summary(SPELLING, spell_rows, **kw), summary(GRAMMAR, spot_rows, **kw))


# ---- the four scenarios -------------------------------------------------
def test_scenario_a_weak_spelling_only():
    r = rec([row(3, 10)], [row(9, 10)])
    assert r.status == "recommend"
    assert [c.course_title for c in r.courses] == ["Spelling Course"]
    assert [s.skill for s in r.strengths] == ["grammar"]
    assert "spelling performance needs improvement" in r.message


def test_scenario_b_weak_grammar_only():
    r = rec([row(9, 10)], [row(3, 10)])
    assert [c.course_title for c in r.courses] == ["Grammar Course"]
    assert "grammar performance needs improvement" in r.message


def test_scenario_c_weak_in_both():
    r = rec([row(3, 10)], [row(4, 10)])
    assert [c.course_title for c in r.courses] == ["Spelling Course", "Grammar Course"]
    assert r.message.startswith("Your performance indicates")


def test_scenario_d_good_in_both():
    r = rec([row(9, 10)], [row(8, 10)])
    assert r.status == "all_good" and r.courses == []
    assert r.message.startswith("Excellent work!")


# ---- the 70% boundary: "below 70" is weak, "70 or above" is fine --------
def test_exactly_70_is_not_weak():
    assert summary(SPELLING, [row(7, 10)]).weak is False


def test_just_below_70_is_weak():
    assert summary(SPELLING, [row(69, 100)]).weak is True


def test_float_edge_does_not_misclassify():
    # 0.7 * 10 style float error must not flip an exact 70%
    assert summary(SPELLING, [row(21, 30)]).weak is False


def test_threshold_is_configurable():
    assert summary(SPELLING, [row(8, 10)], threshold=90).weak is True
    assert summary(SPELLING, [row(8, 10)], threshold=50).weak is False
    r = rec([row(8, 10)], [row(8, 10)], threshold=90)
    assert [c.course_title for c in r.courses] == ["Spelling Course", "Grammar Course"]


# ---- both games required first -----------------------------------------
def test_nothing_played_asks_for_both():
    r = rec([], [])
    assert r.status == "incomplete" and r.courses == []
    assert {s.game for s in r.missing_games} == {"spellbee", "spot"}


def test_only_spellbee_played_asks_for_spot_and_gives_no_course():
    r = rec([row(1, 10)], [])           # terrible spelling, but still no recommendation
    assert r.status == "incomplete" and r.courses == []
    assert [s.game for s in r.missing_games] == ["spot"]
    assert "Spot the Error" in r.message and "Complete" in r.message


def test_only_spot_played_asks_for_spellbee():
    r = rec([], [row(1, 10)])
    assert [s.game for s in r.missing_games] == ["spellbee"]
    assert "Spell Bee" in r.message


# ---- aggregation ---------------------------------------------------------
def test_pooled_accuracy_weights_by_questions():
    # (1/2) and (49/50) pooled = 50/52 = 96.2%, not the mean of 50% and 98%
    s = summary(SPELLING, [row(1, 2), row(49, 50)])
    assert s.accuracy == 96.2


def test_only_the_recent_window_counts():
    newest_first = [row(10, 10)] * 3 + [row(0, 10)] * 7      # old bad attempts, recent good ones
    s = summary(SPELLING, newest_first, window=3, total=10)
    assert s.accuracy == 100.0 and s.attempts_considered == 3 and s.attempts_total == 10


def test_latest_and_best_accuracy():
    s = summary(SPELLING, [row(5, 10), row(9, 10), row(2, 10)])
    assert s.latest_accuracy == 50.0 and s.best_accuracy == 90.0


# ---- bad / incomplete rows ----------------------------------------------
@pytest.mark.parametrize("bad", [
    {}, {"correct_answers": None, "total_questions": 5}, {"correct_answers": 3, "total_questions": 0},
    {"correct_answers": 6, "total_questions": 5}, {"correct_answers": -1, "total_questions": 5},
    {"correct_answers": "x", "total_questions": 5},
])
def test_invalid_rows_are_ignored_not_crashing(bad):
    s = summary(SPELLING, [bad, row(8, 10)])
    assert s.accuracy == 80.0 and s.attempts_considered == 1


def test_only_invalid_rows_counts_as_not_attempted():
    s = summary(SPELLING, [{"correct_answers": 9, "total_questions": 0}])
    assert not s.attempted and s.weak is None
