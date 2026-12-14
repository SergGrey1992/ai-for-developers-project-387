import importlib.util
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

SCRIPT = Path(__file__).resolve().parents[2] / "scripts" / "opencode-result.py"
spec = importlib.util.spec_from_file_location("result", SCRIPT)
result = importlib.util.module_from_spec(spec)
spec.loader.exec_module(result)


class HandoffTest(unittest.TestCase):
    def setUp(self):
        self.directory = TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.root = Path(self.directory.name)
        self.events = self.root / "events.jsonl"
        self.out = self.root / "result"

    def save(self, mode, value, base=""):
        self.events.write_text(json.dumps({"type": "text", "part": {"text": value}}) + "\n")
        result.save(mode, self.out, self.events, base)

    @patch.dict("os.environ", {"REPO": "owner/repo", "NUMBER": "42", "RUN_URL": "https://example.com/run"})
    @patch.object(result, "api", return_value="https://example.com/comment")
    def test_comment(self, api):
        self.save("comment", "Контрольная строка")
        result.publish("comment", self.out)
        endpoint, data = api.call_args.args
        self.assertEqual(endpoint, "repos/owner/repo/issues/42/comments")
        self.assertIn("<!-- opencode-agent-reply -->", data["body"])
        self.assertIn("Контрольная строка", data["body"])
        self.assertIn("https://example.com/run", data["body"])

    @patch.dict("os.environ", {"REPO": "owner/repo", "RUN_URL": "https://example.com/run"})
    @patch.object(result, "api", return_value="https://example.com/issue")
    def test_issue(self, api):
        self.save("create-issue", '{"title":"Task","body":"Description"}')
        result.publish("create-issue", self.out)
        api.assert_called_once_with("repos/owner/repo/issues", {
            "title": "Task", "body": "Description", "labels": ["ready-for-agent"],
        })

    @patch.object(result, "api")
    def test_wrong_operation_is_rejected_before_api(self, api):
        with self.assertRaises(ValueError):
            self.save("create-issue", '{"title":"Task","body":"Description","repo":"other/repo"}')
        api.assert_not_called()

    def git(self, directory, *args):
        return subprocess.check_output(["git", "-C", directory, *args], stderr=subprocess.PIPE)

    def branch_fixture(self):
        original = str(self.root / "original")
        remote = str(self.root / "remote.git")
        publisher = str(self.root / "publisher")
        subprocess.run(["git", "init", "-q", "-b", "main", original], check=True)
        subprocess.run(["git", "init", "-q", "--bare", "-b", "main", remote], check=True)
        for directory in ("apps", "packages"):
            folder = Path(original) / directory
            folder.mkdir()
            (folder / "tracked.txt").write_text("base\n")
        self.git(original, "add", ".")
        self.git(original, "-c", "user.name=Test", "-c", "user.email=test@example.com",
                 "commit", "-qm", "base")
        self.git(original, "remote", "add", "origin", remote)
        self.git(original, "push", "origin", "main")
        subprocess.run(["git", "clone", "-q", remote, publisher], check=True)
        return original, remote, publisher

    @patch.dict("os.environ", {"REPO": "owner/repo", "RUN_URL": "https://example.com/run",
                               "RUN_ID": "123", "BASE_BRANCH": "main"})
    @patch.object(result, "api", return_value="https://example.com/pr")
    def test_patch_and_push_to_new_branch_and_draft_pr(self, api):
        original, remote, publisher = self.branch_fixture()
        file = Path(original) / "apps" / "test.txt"
        file.write_text("control\n")
        base = self.git(original, "rev-parse", "HEAD").decode().strip()
        def from_original(*args, data=None):
            return subprocess.check_output(args, cwd=original, input=data)
        with patch.object(result, "run", side_effect=from_original):
            self.save("create-pr", '{"title":"Draft","body":"Description"}', base)
        def from_publisher(*args, data=None):
            if args[:3] == ("gh", "auth", "setup-git"):
                return b""
            return subprocess.check_output(args, cwd=publisher, input=data)
        with patch.object(result, "run", side_effect=from_publisher):
            result.publish("create-pr", self.out)
        self.assertEqual(self.git(remote, "show", "agent/oc-123:apps/test.txt"), b"control\n")
        self.assertEqual(self.git(remote, "rev-parse", "main").decode().strip(), base)
        api.assert_called_once_with("repos/owner/repo/pulls", {
            "title": "Draft", "body": "Description", "base": "main",
            "head": "agent/oc-123", "draft": True,
        })

    @patch.object(result, "api")
    def test_workflow_patch_is_rejected_before_applying(self, api):
        original, _, publisher = self.branch_fixture()
        path = Path(original) / ".github" / "workflows" / "evil.yml"
        path.parent.mkdir(parents=True)
        path.write_text("unexpected\n")
        self.git(original, "add", "-A")
        patch_file = self.root / "patch"
        patch_file.write_bytes(self.git(original, "diff", "--cached", "--binary"))
        with patch.object(result, "run", side_effect=lambda *args, data=None:
                          subprocess.check_output(args, cwd=publisher, input=data)):
            with self.assertRaises(ValueError):
                result.publish_pr(patch_file, "owner/repo", {"title": "X", "body": "Y"})
        self.assertFalse((Path(publisher) / ".github").exists())
        api.assert_not_called()


if __name__ == "__main__":
    unittest.main()
