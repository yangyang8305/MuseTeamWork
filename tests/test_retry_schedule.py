#!/usr/bin/env python3
"""Unit tests for the shared retry schedule in stress_test.py
(retry_delays / RETRY_DELAYS / open_retry). No network, no real sleep:
open_retry takes injectable sleep/opener fakes. Mirrors the 5 self-tests
in stress_test.py --selftest so the suite runs them under unittest.
Run: python3 -m unittest discover -s tests -v
"""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import stress_test


class FakeResponse:
    def __init__(self, payload):
        self._payload = payload

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def read(self):
        return self._payload


class FakeOpener:
    """Fails the first `fail_times` opens, then succeeds."""

    def __init__(self, fail_times, payload=b"ok"):
        self.fail_times = fail_times
        self.payload = payload
        self.calls = 0

    def open(self, req, timeout=None):
        self.calls += 1
        if self.calls <= self.fail_times:
            raise ConnectionError("simulated drop %d" % self.calls)
        return FakeResponse(self.payload)


class RetryScheduleTests(unittest.TestCase):
    def test_delays_table(self):
        self.assertEqual(stress_test.retry_delays(), (0, 5, 10, 20, 40, 80, 160))
        self.assertEqual(stress_test.RETRY_DELAYS, (0, 5, 10, 20, 40, 80, 160))
        self.assertEqual(sum(stress_test.retry_delays()), 315)  # ~5 min total
        self.assertEqual(len(stress_test.retry_delays()), 7)
        d = stress_test.retry_delays()
        for i in range(1, len(d) - 1):
            self.assertEqual(d[i + 1], 2 * d[i])  # doubling after the first

    def test_first_try_no_sleep(self):
        sleeps = []
        op = FakeOpener(0)
        self.assertEqual(stress_test.open_retry(object(), sleep=sleeps.append, opener=op), b"ok")
        self.assertEqual(sleeps, [])
        self.assertEqual(op.calls, 1)

    def test_succeeds_after_drops(self):
        sleeps = []
        op = FakeOpener(2)
        self.assertEqual(stress_test.open_retry(object(), sleep=sleeps.append, opener=op), b"ok")
        self.assertEqual(sleeps, [5, 10])  # only the waits actually needed
        self.assertEqual(op.calls, 3)

    def test_exhausts_full_schedule(self):
        sleeps = []
        op = FakeOpener(99)
        with self.assertRaises(ConnectionError):
            stress_test.open_retry(object(), sleep=sleeps.append, opener=op)
        self.assertEqual(sleeps, [5, 10, 20, 40, 80, 160])  # full ~5 min schedule
        self.assertEqual(op.calls, 7)

    def test_custom_delays(self):
        sleeps = []
        op = FakeOpener(1)
        out = stress_test.open_retry(object(), sleep=sleeps.append, opener=op, delays=(0, 3))
        self.assertEqual(out, b"ok")
        self.assertEqual(sleeps, [3])
        self.assertEqual(op.calls, 2)


if __name__ == "__main__":
    unittest.main()
