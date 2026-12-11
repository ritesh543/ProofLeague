# { "Depends": "py-genlayer:1jb45aa8ynh2a9c9xn3b7qqh8sm5q93hwfp7jqmwsfhh8jpz09h6" }
"""ProofLeague V2. No deposits, prizes, or code execution."""
import hashlib
import json
import re
from datetime import datetime, timezone
from genlayer import gl, TreeMap, u256

MAX_ENTRIES = 8
MAX_BYTES = 131072
SUBMISSION_SECONDS = 86400
REVIEW_SECONDS = 86400
MAX_CI_ID = 99999999999999999999
RUBRIC = "pinned-evidence-v2"
RULES = (
    ("readme", "Commit-pinned README retrieved", 20),
    ("test", "Test declaration in project manifest", 30),
    ("ci", "Successful GitHub Actions run for this commit", 50),
)


def encode(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"))


def sender():
    return str(gl.message.sender_address).lower()


def now_s():
    return int(datetime.now(timezone.utc).timestamp())


def require(condition, message):
    if not condition:
        raise gl.vm.UserError(message)


def source_for(owner, repo, commit):
    require(bool(re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9-]{0,38}", owner)), "Invalid GitHub owner")
    require(bool(re.fullmatch(r"[A-Za-z0-9_.-]{1,100}", repo)) and repo not in (".", ".."), "Invalid repository")
    require(bool(re.fullmatch(r"[0-9a-fA-F]{40}", commit)), "Use the full 40-character commit")
    return "https://raw.githubusercontent.com/" + owner.lower() + "/" + repo.lower() + "/" + commit.lower() + "/README.md"


def fetch(url, api=False):
    headers = {"Accept-Encoding": "identity", "Accept": "application/vnd.github+json" if api else "text/plain"}
    if api:
        headers["X-GitHub-Api-Version"] = "2022-11-28"
    response = gl.nondet.web.get(url, headers=headers)
    if response.status in (404, 410):
        return "missing", b""
    if response.status != 200:
        return "retry", b""
    if not response.body or len(response.body) > MAX_BYTES:
        return "invalid", b""
    return "fetched", response.body


def parsed_json(body):
    try:
        value = json.loads(body.decode("utf-8"))
        return value if isinstance(value, dict) else {}
    except (UnicodeError, ValueError, RecursionError):
        return {}


def artifact(key, url, status, body=b"", scope="file bytes"):
    result = {"id": key, "url": url, "status": status}
    if body:
        result.update(bytes=len(body), sha256=hashlib.sha256(body).hexdigest(), digest_scope=scope)
    return result


def score_files(entry):
    source = entry["source"]
    raw = source[:-len("README.md")]
    readme_status, readme = fetch(source)
    if readme_status == "retry":
        return {"status": "retry"}
    readme_ok = False
    if readme_status == "fetched":
        try:
            readme_ok = bool(readme.decode("utf-8").strip())
        except UnicodeError:
            pass
    readme_artifact = artifact("readme", source, readme_status, readme)
    if not readme_ok:
        return {"status": "unranked", "reason": "Pinned README is missing, empty, not UTF-8, or too large",
                "artifacts": [readme_artifact]}

    manifest_url = raw + "package.json"
    manifest_status, manifest = fetch(manifest_url)
    if manifest_status == "retry":
        return {"status":"retry"}
    scripts = parsed_json(manifest).get("scripts")
    script = scripts.get("test") if isinstance(scripts, dict) else None
    test_ok = isinstance(script, str) and bool(script.strip()) and len(script) <= 2048 and "no test specified" not in script.lower()
    test_message = "package.json declares scripts.test" if test_ok else "No supported package.json test declaration"
    files = [readme_artifact, artifact("test", manifest_url, manifest_status, manifest)]

    run_id = entry.get("ci_run_id", "")
    ci_ok = False
    ci_message = "No GitHub Actions run ID submitted"
    if run_id:
        repository = entry["repository"].lower()
        api_url = "https://api.github.com/repos/" + repository + "/actions/runs/" + run_id
        run_url = "https://github.com/" + repository + "/actions/runs/" + run_id
        ci_status, data = fetch(api_url, api=True)
        if ci_status == "retry":
            return {"status": "retry"}
        run = parsed_json(data)
        repo = run.get("repository")
        head_repo = run.get("head_repository")
        repo_name = repo.get("full_name", "") if isinstance(repo, dict) else ""
        head_name = head_repo.get("full_name", "") if isinstance(head_repo, dict) else ""
        sha = run.get("head_sha")
        attempt = run.get("run_attempt")
        matches = (
            str(run.get("id")) == run_id and sha == entry["commit"] and
            isinstance(repo_name, str) and repo_name.lower() == repository and
            isinstance(head_name, str) and head_name.lower() == repository and
            run.get("event") == "push" and type(attempt) is int and 1 <= attempt <= 9999
        )
        if matches and run.get("status") != "completed":
            return {"status": "retry"}
        if matches:
            conclusion = run.get("conclusion")
            ci_ok = conclusion == "success"
            ci_message = "GitHub reports success at the submitted commit" if ci_ok else "The matching run did not complete successfully"
            normalized = encode({
                "id": run_id, "repository": repository, "head_sha": sha, "event": "push",
                "status": "completed", "conclusion": conclusion if isinstance(conclusion, str) and len(conclusion) <= 24 else "",
                "run_attempt": attempt,
            }).encode("utf-8")
            files.append(artifact("ci", run_url, "matched", normalized, "normalized GitHub run fields"))
        else:
            files.append(artifact("ci", run_url, "missing" if ci_status == "missing" else "mismatched"))
            ci_message = "No public same-repository push run matched the submitted run ID and exact commit"

    results = (
        (True, "Fetched and hashed exact pinned README bytes"),
        (test_ok, test_message),
        (ci_ok, ci_message),
    )
    checks = []
    for (key, label, max_points), (passed, excerpt) in zip(RULES, results):
        checks.append({"id":key,"label":label,"points":max_points if passed else 0,"max":max_points,"excerpt":excerpt})
    return {"status":"scored","score":sum(x["points"] for x in checks),"checks":checks,
            "sha256":readme_artifact["sha256"],"bytes":len(readme),"artifacts":files}


class ProofLeague(gl.Contract):
    count: u256
    boards: TreeMap[u256, str]
    entries: TreeMap[str, str]
    seen: TreeMap[str, bool]

    def __init__(self):
        self.count = u256(0)

    def _key(self, board, slot):
        return str(int(board)) + ":" + str(int(slot))

    def _get(self, board):
        raw = self.boards.get(board, "")
        require(bool(raw), "Challenge not found")
        return json.loads(raw)

    @gl.public.view
    def directory(self) -> str:
        first = max(1, int(self.count) - 11)
        return encode([json.loads(self.boards[u256(i)]) for i in range(int(self.count), first - 1, -1)])

    @gl.public.view
    def challenge(self, board: u256) -> str:
        if board not in self.boards:
            return ""
        b = self._get(board)
        b["entries"] = [json.loads(self.entries[self._key(board, i)]) for i in range(1, b["entries_count"] + 1)]
        return encode(b)

    @gl.public.write
    def create_challenge(self, title: str, brief: str) -> None:
        title = title.strip()
        brief = brief.strip()
        require(6 <= len(title) <= 72 and 20 <= len(brief) <= 400, "Check title and brief length")
        created = now_s()
        self.count = u256(int(self.count) + 1)
        self.boards[self.count] = encode({"id":int(self.count),"title":title,"brief":brief,"host":sender(),
            "phase":"open","entries_count":0,"judged_count":0,"rubric":RUBRIC,"created_at":created,
            "submission_deadline":created + SUBMISSION_SECONDS,
            "review_deadline":created + SUBMISSION_SECONDS + REVIEW_SECONDS})

    def _submit(self, board, owner, repo, commit, run_id):
        b = self._get(board)
        require(b["phase"] == "open" and now_s() < b["submission_deadline"], "Submissions are closed")
        require(b["entries_count"] < MAX_ENTRIES, "Challenge is full")
        who = sender()
        require(who != b["host"], "Host cannot enter their own challenge")
        source = source_for(owner, repo, commit)
        wallet_key = str(int(board)) + ":wallet:" + who
        repo_key = str(int(board)) + ":repo:" + owner.lower() + "/" + repo.lower()
        require(not self.seen.get(wallet_key, False), "Wallet already entered")
        require(not self.seen.get(repo_key, False), "Repository already entered")
        slot = b["entries_count"] + 1
        self.entries[self._key(board, slot)] = encode({"id":slot,"wallet":who,"repository":owner + "/" + repo,
            "commit":commit.lower(),"source":source,"ci_run_id":run_id,"verdict":None})
        self.seen[wallet_key] = True
        self.seen[repo_key] = True
        b["entries_count"] = slot
        self.boards[board] = encode(b)

    @gl.public.write
    def submit(self, board: u256, owner: str, repo: str, commit: str) -> None:
        self._submit(board, owner, repo, commit, "")

    @gl.public.write
    def submit_with_ci(self, board: u256, owner: str, repo: str, commit: str, run_id: u256) -> None:
        require(0 < int(run_id) <= MAX_CI_ID, "Invalid GitHub Actions run ID")
        self._submit(board, owner, repo, commit, str(int(run_id)))

    @gl.public.write
    def lock(self, board: u256) -> None:
        b = self._get(board)
        require(b["phase"] == "open", "Challenge is not open")
        current = now_s()
        deadline = b["submission_deadline"]
        require(current >= deadline or sender() == b["host"], "Only the host can lock before the submission deadline")
        if b["entries_count"] < 2:
            require(current >= deadline, "Need two submissions before locking")
            b["phase"] = "cancelled"
        elif current >= b["review_deadline"]:
            b["phase"] = "cancelled"
        else:
            b["phase"] = "judging"
        b["locked_at"] = current
        self.boards[board] = encode(b)

    @gl.public.write
    def verify(self, board: u256, slot: u256) -> None:
        b = self._get(board)
        require(b["phase"] == "judging" and now_s() < b["review_deadline"], "Review is not open")
        require(1 <= int(slot) <= b["entries_count"], "Submission not found")
        key = self._key(board, slot)
        item = json.loads(self.entries[key])
        require(item["verdict"] is None, "Verdict already recorded")
        def fetch_verdict():
            return encode(score_files(item))
        verdict = json.loads(gl.eq_principle.strict_eq(fetch_verdict))
        require(verdict["status"] != "retry", "Evidence source temporarily unavailable or CI incomplete; retry")
        item["verdict"] = verdict
        self.entries[key] = encode(item)
        b["judged_count"] += 1
        self.boards[board] = encode(b)

    @gl.public.write
    def finalize(self, board: u256) -> None:
        b = self._get(board)
        current = now_s()
        require(b["phase"] == "judging", "Challenge is not in judging")
        require(b["judged_count"] == b["entries_count"] or current >= b["review_deadline"],
                "Verify every entry or wait until the review deadline")
        scored = []
        timed_out = 0
        for i in range(1, b["entries_count"] + 1):
            key = self._key(board, i)
            item = json.loads(self.entries[key])
            verdict = item["verdict"]
            if verdict is None:
                item["verdict"] = {"status":"unranked","reason":"Review deadline passed before verification"}
                self.entries[key] = encode(item)
                timed_out += 1
            elif verdict["status"] == "scored":
                scored.append({"entry":i,"score":verdict["score"]})
        scored.sort(key=lambda item: (-item["score"], item["entry"]))
        for i, item in enumerate(scored):
            item["rank"] = scored[i-1]["rank"] if i and item["score"] == scored[i-1]["score"] else i+1
        b["phase"] = "finalized" if len(scored) >= 2 else "cancelled"
        b["ranking"] = scored if len(scored) >= 2 else []
        b["partial_review"] = timed_out > 0
        b["timed_out_count"] = timed_out
        b["finalized_at"] = current
        if b["phase"] == "cancelled":
            b["reason"] = "Fewer than two submissions had rankable evidence"
        self.boards[board] = encode(b)
