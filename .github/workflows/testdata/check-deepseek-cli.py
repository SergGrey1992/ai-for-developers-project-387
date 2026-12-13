"""Test pinned OpenCode binaries against a loopback DeepSeek fixture.

Usage: python3 check-deepseek-cli.py /path/to/opencode-1 /path/to/opencode-2
"""
import json
import os
from pathlib import Path
import subprocess
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from tempfile import TemporaryDirectory
from threading import Thread
import sys

MODEL = "deepseek-flash"
KEY = "fake-deepseek-key"
REASONING = "mock reasoning"
RESULT = "fixture-read-387"


class DeepSeekFixture(BaseHTTPRequestHandler):
    def log_message(self, *_args):
        pass

    def do_POST(self):
        request = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        try:
            deltas, finish = self.reply(request)
        except AssertionError as error:
            self.server.errors.append(str(error))
            self.send_error(400, "Mock contract mismatch")
            return

        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.end_headers()
        for delta in deltas + [{}]:
            event = {
                "id": "chatcmpl-fixture", "object": "chat.completion.chunk",
                "created": 1, "model": MODEL,
                "choices": [{"index": 0, "delta": delta, "finish_reason": None if delta else finish}],
            }
            self.wfile.write(f"data: {json.dumps(event)}\n\n".encode())
        self.wfile.write(b"data: [DONE]\n\n")

    def reply(self, request):
        assert self.path == "/v1/chat/completions", "Unexpected endpoint"
        assert self.headers.get("Authorization") == f"Bearer {KEY}", "Expected the DeepSeek key"
        assert request["model"] == MODEL and request.get("stream"), "Expected the Flash stream"
        tools = {tool["function"]["name"]: tool["function"] for tool in request.get("tools", [])}
        if not tools:
            return [{"role": "assistant", "content": "Fixture title"}], "stop"

        messages = request["messages"]
        self.server.tool_turns += 1
        if self.server.tool_turns == 1:
            assert "read" in tools, "Missing read tool"
            properties = tools["read"]["parameters"]["properties"]
            path_key = "filePath" if "filePath" in properties else "path"
            assert path_key in properties, "Unexpected read schema"
            arguments = json.dumps({path_key: str(self.server.fixture)})
            call = {"index": 0, "id": "call_fixture", "type": "function",
                    "function": {"name": "read", "arguments": arguments}}
            return [
                {"role": "assistant", "content": None, "reasoning_content": ""},
                {"reasoning_content": REASONING},
                {"tool_calls": [call]},
            ], "tool_calls"

        assert self.server.tool_turns == 2, "Unexpected extra tool turn"
        assert any(m.get("tool_calls") and m.get("reasoning_content") == REASONING for m in messages), (
            "Missing reasoning_content in the replayed assistant message"
        )
        assert any(m["role"] == "tool" and m.get("tool_call_id") == "call_fixture"
                   and RESULT in str(m.get("content")) for m in messages), "Missing read result"
        return [{"role": "assistant", "content": RESULT}], "stop"


def check(binary, version):
    v2 = version.startswith("2.")
    with TemporaryDirectory() as temp, ThreadingHTTPServer(("127.0.0.1", 0), DeepSeekFixture) as server:
        root = Path(temp).resolve()
        repo = root / "repo"
        subprocess.run(["git", "init", "--quiet", str(repo)], check=True)
        server.fixture = repo / "fixture.txt"
        server.fixture.write_text(RESULT)
        server.errors = []
        server.tool_turns = 0
        base_url = f"http://127.0.0.1:{server.server_port}/v1"
        if v2:
            config = {
                "providers": {"deepseek": {"settings": {"baseURL": base_url}}},
                "agents": {"ci-reviewer": {
                    "mode": "primary",
                    "system": "Read only the test file.",
                    "permissions": [
                        {"action": "edit", "resource": "*", "effect": "deny"},
                        {"action": "shell", "resource": "*", "effect": "deny"},
                        {"action": "read", "resource": "*", "effect": "allow"},
                    ],
                }},
            }
        else:
            config = {"provider": {"deepseek": {"options": {"baseURL": base_url}}}}
        config_file = repo / "opencode.json"
        config_file.write_text(json.dumps(config))
        # Use fresh config/state and a dummy key. Block non-loopback requests through the proxy.
        env = {
            "PATH": os.environ["PATH"], "DEEPSEEK_API_KEY": KEY, "CI": "true",
            "OPENCODE_DISABLE_AUTOUPDATE": "true", "OPENCODE_DISABLE_MODELS_FETCH": "true",
            "OPENCODE_CONFIG": str(config_file),
            "HTTP_PROXY": "http://127.0.0.1:1", "HTTPS_PROXY": "http://127.0.0.1:1",
            "ALL_PROXY": "http://127.0.0.1:1", "NO_PROXY": "127.0.0.1",
        }
        for directory in ("CONFIG", "DATA", "CACHE", "STATE"):
            env[f"XDG_{directory}_HOME"] = str(root / directory.lower())

        def run(*args):
            return subprocess.run(
                [binary, *args], cwd=repo, env=env, text=True, capture_output=True, timeout=45,
            )

        assert run("--version").stdout.strip().removeprefix("opencode v") == version
        models = run("models", "--standalone" if v2 else "deepseek")
        assert models.returncode == 0 and f"deepseek/{MODEL}" in models.stdout.splitlines()
        worker = Thread(target=server.serve_forever, daemon=True)
        worker.start()
        try:
            flags = ("--standalone", "--archived", "--agent", "ci-reviewer") if v2 else ()
            result = run("run", *flags, "--model", f"deepseek/{MODEL}", "Read fixture.txt.")
        finally:
            server.shutdown()
        assert not server.errors, server.errors
        assert result.returncode == 0 and server.tool_turns == 2 and RESULT in result.stdout, result.stderr
        print(f"PASS: OpenCode {version}: deepseek-flash, read, tool result and reasoning replay")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    for executable, pinned_version in zip(sys.argv[1:], ("1.19.6", "2.3.2")):
        check(Path(executable).resolve(strict=True), pinned_version)
