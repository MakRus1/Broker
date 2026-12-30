import json
from pathlib import Path
import sys
import unittest
from unittest.mock import Mock, patch

# При запуске через scripts/ci-tools.py корень репозитория может отсутствовать в sys.path.
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
try:
    from scripts.performance.registry import check_page, measure, one, small_sample
finally:
    sys.path.pop(0)


class RegistryTest(unittest.TestCase):
    def test_sample(self):
        expected = small_sample(8)
        self.assertEqual(len(expected), 8)
        self.assertEqual(expected[-1]["container_number"], "TEST0000008")
        page = [{"container_number": x["container_number"], "route_segments": [{}, {}]}
                for x in expected]
        self.assertTrue(check_page(page, expected))
        self.assertFalse(check_page(page[1:], expected))
        self.assertFalse(check_page(page[::-1], expected))
        page[0]["route_segments"].pop()
        self.assertFalse(check_page(page, expected))

    def test_segments_must_be_an_array(self):
        expected = small_sample(1)
        row = {"container_number": "TEST0000001"}
        self.assertFalse(check_page([row], expected))
        for value in ("ab", {"sea": {}, "rail": {}}, None, 2):
            with self.subTest(value=value):
                self.assertFalse(check_page([{**row, "route_segments": value}], expected))

    def test_request_and_response(self):
        expected = small_sample(8)
        items = [{"container_number": row["container_number"], "route_segments": [{}, {}]}
                 for row in expected]
        conn = Mock()
        response = conn.getresponse.return_value
        response.status = 200
        response.read.return_value = json.dumps({"items": items}).encode()
        status, elapsed = one(conn, {}, expected)
        self.assertEqual(status, "ok")
        self.assertGreaterEqual(elapsed, 0)
        method, path, body, _ = conn.request.call_args.args
        self.assertEqual((method, path), ("POST", "/api/v1/transportations/list"))
        self.assertEqual(json.loads(body), {
            "limit": 50, "sort": "container_number", "descending": False,
        })

    def test_errors_are_not_successful_timings(self):
        for status, data, error in [
            (503, b"unavailable", "503"),
            (200, b'{"items":[]}', "rows"),
            (200, b"invalid", "JSONDecodeError"),
        ]:
            with self.subTest(error=error):
                conn = Mock()
                response = conn.getresponse.return_value
                response.status = status
                response.read.return_value = data
                self.assertEqual(one(conn, {}, small_sample(8)), (error, None))

    def test_failed_warmup_stops_before_measurement(self):
        with patch("scripts.performance.registry.http.client.HTTPConnection") as factory:
            conn = factory.return_value
            conn.getresponse.return_value.status = 403
            with self.assertRaisesRegex(RuntimeError, "403"):
                measure({"cookie": "", "csrf": ""}, workers=1, seconds=1, rows=8)
            conn.request.assert_called_once()
            conn.close.assert_called_once()

    def test_broken_barrier_after_successful_warmup(self):
        from threading import BrokenBarrierError

        with patch("scripts.performance.registry.one", return_value=("ok", 1.0)) as request, \
                patch("threading.Barrier.wait", side_effect=BrokenBarrierError):
            with self.assertRaisesRegex(RuntimeError, "синхронизации"):
                measure({"cookie": "", "csrf": ""}, workers=2, seconds=1, rows=8)
        self.assertEqual(request.call_count, 6)
