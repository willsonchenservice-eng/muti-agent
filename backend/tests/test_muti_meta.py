from muti_meta import META_END, META_START, parse_muti_task_meta


def test_completed_with_strip():
    raw = "Done.\n" + META_START + "\n" + '{"phase":"completed","summary":"ok"}\n' + META_END
    r = parse_muti_task_meta(raw)
    assert "MUTI_TASK_META" not in r.display_text
    assert r.phase == "completed"
    assert r.summary == "ok"


def test_needs_user():
    raw = (
        'Need path.\n<<<MUTI_TASK_META\n{"phase":"needs_user","questions":"which dir?"}\n>>>'
    )
    r = parse_muti_task_meta(raw)
    assert r.phase == "needs_user"
    assert r.questions == "which dir?"


def test_invalid_json_keeps_phase_none():
    raw = "x\n<<<MUTI_TASK_META\n{bad\n>>>"
    r = parse_muti_task_meta(raw)
    assert r.phase is None
    assert "x" in r.display_text


def test_last_meta_wins():
    raw = (
        'a\n<<<MUTI_TASK_META\n{"phase":"needs_user"}\n>>>\nb\n<<<MUTI_TASK_META\n'
        '{"phase":"completed","summary":"z"}\n>>>'
    )
    r = parse_muti_task_meta(raw)
    assert r.phase == "completed"
    assert r.summary == "z"
