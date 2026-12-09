import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import desk

class AdapterTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        for mock in [patch.object(desk, "DB", str(Path(tmp.name) / "db")),
                     patch.object(desk, "LIVE", "live"),
                     patch.dict(desk.os.environ, LLM_URL="https://llm.example.test/chat/completions",
                                LLM_MODEL="test", LLM_KEY="fake", BITRIX_WEBHOOK="https://crm.example.test/rest/test")]:
            mock.start()
            self.addCleanup(mock.stop)
        self.data = dict(email="studio@example.test", message="Нужна смета")
    def test_confirmed_payload(self):
        classification = {"choices":[{"message":{"content":'{"category":"sales","confidence":0.9}'}}]}
        with patch.object(desk, "post", side_effect=[classification, {"result":42}]) as post:
            lead = desk.intake(self.data)
            self.assertEqual(lead["state"], "draft")
            self.assertEqual(desk.approve(lead["id"])["crm_id"], "42")
            url, payload = post.call_args.args
            self.assertTrue(url.endswith("/crm.lead.add.json"))
            self.assertEqual(payload["fields"]["EMAIL"][0]["VALUE"], self.data["email"])
    def test_uncertain_delivery(self):
        with patch.object(desk, "post", side_effect=TimeoutError) as post:
            lead = desk.intake(self.data)
            self.assertEqual(lead["state"], "review")
            self.assertEqual(desk.approve(lead["id"], "other")["state"], "reconcile")
            self.assertEqual(desk.approve(lead["id"])["state"], "reconcile")
            self.assertEqual(post.call_count, 2)

