#!/usr/bin/env python3
"""Fake `gh` CLI for local testing of the history-based gate script.

Reads a fixture JSON (env FIXTURE) describing fake workflow runs and their
per-attempt job results, and answers the exact `gh` invocations the gate
script makes:

  gh api repos/OWNER/REPO/pulls/NUMBER --jq '.head.sha // ""'
  gh api "repos/OWNER/REPO/actions/workflows/opencode.yml/runs?per_page=100&page=N"
  gh api "repos/OWNER/REPO/actions/runs/RUN_ID/attempts/ATTEMPT[/jobs]"
  gh issue comment NUMBER --repo REPO --body-file PATH
  gh api --method POST repos/OWNER/REPO/issues/NUMBER/comments --field body=@PATH --jq .html_url

Fixture shape:
{
  "runs": [
    {
      "id": 1001, "run_attempt": 2, "display_title": "oc #42",
      "attempts": [
        {"status": "completed", "conclusion": "cancelled",
         "jobs_response": {"total_count": 0, "jobs": []}},
        {"status": "completed", "conclusion": "success"}
      ]
    }
  ],
  "api_down": false,          # if true, run-list calls fail
  "jobs_api_down_for": []     # list of run_ids for which the per-attempt jobs call fails
}
"""
import json
import os
import sys

FIXTURE = os.environ["FIXTURE"]
COMMENTS_LOG = os.environ.get("COMMENTS_LOG", "/dev/null")


def load():
    with open(FIXTURE) as f:
        return json.load(f)


def main():
    args = sys.argv[1:]
    data = load()

    if args[:3] == ["api", "--method", "POST"]:
        if (len(args) != 8 or args[3] != "repos/owner/repo/issues/42/comments"
                or args[4] != "--field" or not args[5].startswith("body=@")
                or args[6:] != ["--jq", ".html_url"]):
            print(f"unexpected gh REST comment invocation: {args}", file=sys.stderr)
            return 1
        with open(args[5].removeprefix("body=@"), encoding="utf-8") as body:
            with open(COMMENTS_LOG, "a", encoding="utf-8") as log:
                log.write(body.read())
        print("https://github.example/comment")
        return 0

    if args[:1] == ["api"]:
        path = args[1]

        if "/pulls/" in path and "actions" not in path:
            print("deadbeefcafebabe00000000000000000000001\t2026-12-01T00:00:00Z")
            return 0

        if "/actions/workflows/opencode.yml/runs" in path:
            if data.get("api_down"):
                print("simulated API outage while listing runs", file=sys.stderr)
                return 1
            # parse page number (careful: "per_page=100" also contains "page=")
            page = 1
            if "&page=" in path:
                page = int(path.split("&page=")[1].split("&")[0])
            elif "?page=" in path:
                page = int(path.split("?page=")[1].split("&")[0])
            per_page = 100
            runs = data.get("runs", [])
            start = (page - 1) * per_page
            chunk = runs[start : start + per_page]
            out = {
                "total_count": len(runs),
                "workflow_runs": [
                    {
                        "id": r["id"],
                        "display_title": r["display_title"],
                        "run_attempt": r["run_attempt"],
                        **{key: r[key] for key in ("event", "status", "conclusion", "created_at") if key in r},
                    }
                    for r in chunk
                ],
            }
            print(json.dumps(out))
            return 0

        if "/actions/runs/" in path and "/attempts/" in path:
            parts = path.split("/")
            run_id = int(parts[parts.index("runs") + 1])
            attempt = int(parts[parts.index("attempts") + 1])
            run = next((r for r in data.get("runs", []) if r["id"] == run_id), {})
            attempts = run.get("attempts", [])
            result = (
                attempts[attempt - 1] if attempt <= len(attempts)
                else {"status": "queued", "conclusion": None}
            )

            if not path.endswith("/jobs"):
                print(f'{result["status"]}/{result["conclusion"]}')
                return 0

            if run_id in data.get("jobs_api_down_for", []):
                print(f"simulated API outage for run {run_id} jobs", file=sys.stderr)
                return 1

            if "jobs_response" in result:
                print(json.dumps(result["jobs_response"]))
            else:
                job = {"name": "opencode", "status": result["status"],
                       "conclusion": result["conclusion"]}
                print(json.dumps({"jobs": [job]}))
            return 0

        print(f"unexpected gh api path: {path}", file=sys.stderr)
        return 1

    if args[:2] == ["issue", "comment"]:
        with open(COMMENTS_LOG, "a") as f:
            f.write("COMMENT-POSTED\n")
        return 0

    print(f"unexpected gh invocation: {args}", file=sys.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(main())
