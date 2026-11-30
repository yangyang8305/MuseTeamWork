#!/usr/bin/env python3
"""Unit tests for the fleet_send.py liveness gate (is_silent pure function).
No network: the decision rule is tested, not the bus_agents call.
Run: python3 -m unittest discover -s tests -v
"""
import os
import sys
import unittest
from datetime import datetime, timezone, timedelta

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import fleet_send


def iso(dt):
    return dt.strftime("%Y-%m-%dT%H:%M:%S.000Z")


class IsSilentTests(unittest.TestCase):
    def setUp(self):
        self.now = datetime(2026, 12, 1, 0, 30, tzinfo=timezone.utc)

    def test_recent_heartbeat_not_silent(self):
        silent, age = fleet_send.is_silent(iso(self.now - timedelta(seconds=67)), self.now)
        self.assertFalse(silent)
        self.assertEqual(age, 67)

    def test_watchdog_gap_not_silent(self):
        # 12.7 min silence is a normal watchdog-cycle gap, must not block.
        silent, age = fleet_send.is_silent(iso(self.now - timedelta(seconds=765)), self.now)
        self.assertFalse(silent)

    def test_dead_member_silent(self):
        silent, age = fleet_send.is_silent(iso(self.now - timedelta(hours=5)), self.now)
        self.assertTrue(silent)
        self.assertEqual(age, 18000)

    def test_exactly_at_threshold_not_silent(self):
        silent, _ = fleet_send.is_silent(iso(self.now - timedelta(seconds=1800)), self.now)
        self.assertFalse(silent)

    def test_just_over_threshold_silent(self):
        silent, _ = fleet_send.is_silent(iso(self.now - timedelta(seconds=1801)), self.now)
        self.assertTrue(silent)

    def test_unparseable_last_seen_never_blocks(self):
        silent, age = fleet_send.is_silent("not-a-date", self.now)
        self.assertFalse(silent)
        self.assertIsNone(age)

    def test_empty_last_seen_never_blocks(self):
        silent, age = fleet_send.is_silent("", self.now)
        self.assertFalse(silent)
        self.assertIsNone(age)


if __name__ == "__main__":
    unittest.main()
