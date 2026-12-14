#!/usr/bin/env python3
"""Pass OpenCode output to trusted publishers as data."""
import json
import os
from pathlib import Path
import re
import subprocess
import sys


def run(*args, data=None):
    return subprocess.check_output(args, input=data)


def api(route, payload):
    return run("gh", "api", "--method", "POST", route, "--input", "-",
               "--jq", ".html_url", data=json.dumps(payload).encode()).decode().strip()


def text(value, limit):
    if not isinstance(value, str) or not value.strip() or len(value) > limit or "\0" in value:
        raise ValueError("Invalid or oversized result")
    return value.strip()


def save(mode, output, events, base):
    parts = []
    for line in events.read_text().splitlines():
        event = json.loads(line)
        if event.get("type") == "error":
            raise ValueError("CLI emitted an error")
        if event.get("type") == "text":
            parts.append(event["part"]["text"])
    answer = text("".join(parts), 48000)
    result = {"comment": answer} if mode == "comment" else json.loads(answer)
    validate(mode, result)
    output.mkdir()
    (output / "result.json").write_text(json.dumps(result))
    if mode == "create-pr":
        run("git", "add", "-A", "--", "apps", "packages")
        patch = run("git", "diff", "--cached", "--binary", "--no-ext-diff", base, "--", "apps", "packages")
        if not patch or len(patch) > 500000:
            raise ValueError("Missing or oversized patch")
        (output / "changes.patch").write_bytes(patch)


def validate(mode, result):
    if not isinstance(result, dict):
        raise ValueError("Expected result object")
    if mode == "comment" and set(result) == {"comment"}:
        text(result["comment"], 48000)
    elif mode in {"create-issue", "create-pr"} and set(result) == {"title", "body"}:
        text(result["title"], 200)
        text(result["body"], 48000)
    else:
        raise ValueError("Result does not match the requested operation")


def publish(mode, directory):
    result = json.loads((directory / "result.json").read_text())
    validate(mode, result)
    repo = os.environ["REPO"]
    if mode == "comment":
        run_url = os.environ["RUN_URL"]
        number = int(os.environ["NUMBER"])
        body = f"<!-- opencode-agent-reply -->\n\n{result['comment']}\n\n[Логи запуска]({run_url})"
        print(api(f"repos/{repo}/issues/{number}/comments", {"body": body}))
    elif mode == "create-issue":
        print(api(f"repos/{repo}/issues", {**result, "labels": ["ready-for-agent"]}))
    else:
        publish_pr(directory / "changes.patch", repo, result)


def publish_pr(patch, repo, result):
    if patch.stat().st_size > 500000:
        raise ValueError("Oversized patch")
    if run("git", "status", "--porcelain").strip():
        raise ValueError("Publisher must start with a clean checkout")
    patch = patch.resolve()
    entries = run("git", "apply", "--numstat", "-z", str(patch)).split(b"\0")[:-1]
    names = [entry.split(b"\t", 2)[-1] for entry in entries]
    if not names or any(not re.fullmatch(rb"(?:apps|packages)/[A-Za-z0-9_@./-]+", name)
                        or any(part in {b"", b".", b"..", b".github", b".opencode", b".agents",
                                        b"AGENTS.md", b".gitattributes", b".gitmodules"}
                               for part in name.split(b"/")) for name in names):
        raise ValueError("Patch contains paths outside the allowed project files")
    run("git", "apply", "--index", str(patch))
    staged = run("git", "diff", "--cached", "--no-renames", "--name-only", "-z").split(b"\0")[:-1]
    if set(staged) != set(names):
        raise ValueError("Patch paths differ from staged files")
    for entry in run("git", "ls-files", "--stage", "-z", "--", *[os.fsdecode(n) for n in names]).split(b"\0"):
        if entry and entry.split(b" ", 1)[0] not in {b"100644", b"100755"}:
            raise ValueError("Patch contains a symlink or submodule")
    branch = "agent/oc-" + str(int(os.environ["RUN_ID"]))
    base = os.environ["BASE_BRANCH"]
    run("git", "-c", "core.hooksPath=/dev/null", "-c", "user.name=OpenCode",
        "-c", "user.email=41898282+github-actions[bot]@users.noreply.github.com",
        "commit", "-m", "feat: изменения по запросу OpenCode")
    run("gh", "auth", "setup-git", "--hostname", "github.com")
    run("git", "-c", "core.hooksPath=/dev/null", "push", f"--force-with-lease=refs/heads/{branch}:", "origin", f"HEAD:refs/heads/{branch}")
    print(api(f"repos/{repo}/pulls", {**result, "base": base, "head": branch, "draft": True}))


if __name__ == "__main__":
    action, mode, directory, *rest = sys.argv[1:]
    try:
        if action == "save":
            save(mode, Path(directory), Path(rest[0]), rest[1])
        elif action == "publish":
            publish(mode, Path(directory))
        else:
            raise ValueError("Unknown action")
    except (ValueError, OSError, KeyError, subprocess.CalledProcessError):
        sys.exit("OpenCode result rejected or publication failed. Check the job log.")
