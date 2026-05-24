from models.integrity import error_result, json_response, success_result


def test_success_result_shape():
    result = success_result([{"branch": "30"}], timestamp="2026-05-23T00:00:00Z")

    assert result == {
        "success": True,
        "count": 1,
        "data": [{"branch": "30"}],
        "checked_at": "2026-05-23T00:00:00Z",
    }


def test_error_result_shape():
    result = error_result("AIS failed", timestamp="2026-05-23T00:00:00Z")

    assert result == {
        "success": False,
        "error": "AIS failed",
        "checked_at": "2026-05-23T00:00:00Z",
    }


def test_json_response_keeps_valid_json():
    text = json_response(success_result([{"item": "A"}], timestamp="2026-05-23T00:00:00Z"))

    assert '"success": true' in text
    assert '"count": 1' in text