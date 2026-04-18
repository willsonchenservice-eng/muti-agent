from ceo_dispatch import parse_ceo_dispatch


def test_parse_array():
    raw = 'Plan.\n<<<CEO_DISPATCH\n[{"agent_id":"a1","title":"T","description":"D"}]\n>>>'
    disp, items = parse_ceo_dispatch(raw)
    assert "CEO_DISPATCH" not in disp
    assert len(items) == 1
    assert items[0]["agent_id"] == "a1"
    assert items[0]["title"] == "T"


def test_empty_array():
    raw = "x\n<<<CEO_DISPATCH\n[]\n>>>"
    disp, items = parse_ceo_dispatch(raw)
    assert items == []
