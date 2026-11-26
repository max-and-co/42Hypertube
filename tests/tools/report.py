#!/usr/bin/env python3
"""Map test results to subject requirement IDs.

Reads the backend JUnit files and the Playwright JSON report written by
tests/run.sh, prints one line per requirement of tests/SUBJECT_MATRIX.md and
the pass/fail counts per suite and browser. With --write, fills the matrix's
"Tests" and "Status" columns. Exits 1 unless every requirement has at least
one test and every test passed.

Test names carry their IDs: test_UI_1_UI_2_... (pytest) or "[UI-1][UI-2] ..."
(Playwright).
"""
import argparse
import json
import re
import sys
import xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path

PREFIXES = "INTRO|GEN|UI|LIB|VID|API|ELIM|SUB|BONUS"
PY_ID = re.compile(rf"(?<![A-Za-z])({PREFIXES})_(\d+)(?=_|$|\[)")
PW_ID = re.compile(rf"\[({PREFIXES})-(\d+)\]")
ROW = re.compile(rf"^\| ({PREFIXES})-(\d+) \|")


def backend_results(out: Path) -> list[dict]:
    results = []
    for name in ("backend-junit.xml", "logs-junit.xml"):
        path = out / name
        if not path.exists():
            continue
        for case in ET.parse(path).iter("testcase"):
            outcome = "passed"
            for child in case:
                if child.tag in ("failure", "error"):
                    outcome = "failed"
                elif child.tag == "skipped":
                    outcome = "skipped"
            test_name = case.get("name", "")
            base = test_name.split("[")[0]
            ids = {f"{p}-{n}" for p, n in PY_ID.findall(base)}
            results.append({"suite": "backend", "project": "pytest", "file": case.get("classname", "").split(".")[-1],
                            "name": base, "full": test_name, "ids": ids, "outcome": outcome})
    return results


def e2e_results(out: Path) -> list[dict]:
    path = out / "e2e-results.json"
    if not path.exists():
        return []
    report = json.loads(path.read_text())
    results = []

    def walk(suite, file=""):
        file = suite.get("file") or file
        for spec in suite.get("specs", []):
            for test in spec.get("tests", []):
                status = test.get("status")  # expected / unexpected / flaky / skipped
                outcome = {"expected": "passed", "unexpected": "failed", "flaky": "failed", "skipped": "skipped"}.get(status, "failed")
                ids = {f"{p}-{n}" for p, n in PW_ID.findall(spec["title"])}
                results.append({"suite": "e2e", "project": test.get("projectName", "?"), "file": Path(file).name,
                                "name": spec["title"], "full": spec["title"], "ids": ids, "outcome": outcome})
        for child in suite.get("suites", []):
            walk(child, file)

    for suite in report.get("suites", []):
        walk(suite)
    return results


def short(result: dict) -> str:
    if result["suite"] == "backend":
        return f"`{result['file']}::{result['name']}`"
    title = PW_ID.sub("", result["name"]).strip()
    return f"e2e `{result['file']}`: {title}"


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default="tests/.qa/out")
    parser.add_argument("--matrix", default="tests/SUBJECT_MATRIX.md")
    parser.add_argument("--write", action="store_true", help="fill the matrix Tests and Status columns")
    args = parser.parse_args()

    out, matrix = Path(args.out), Path(args.matrix)
    results = backend_results(out) + e2e_results(out)
    by_id: dict[str, list[dict]] = defaultdict(list)
    for result in results:
        for req in result["ids"]:
            by_id[req].append(result)

    lines = matrix.read_text().splitlines()
    rows = [ROW.match(line) for line in lines]
    requirement_ids = [f"{m.group(1)}-{m.group(2)}" for m in rows if m]

    ok = True
    print("\n=== Requirements (tests/SUBJECT_MATRIX.md) ===")
    statuses: dict[str, str] = {}
    for req in requirement_ids:
        tests = [r for r in by_id.get(req, []) if r["outcome"] != "skipped"]
        backend = [r for r in tests if r["suite"] == "backend"]
        e2e = [r for r in tests if r["suite"] == "e2e"]
        failed = [r for r in tests if r["outcome"] != "passed"]
        status = "MISSING" if not tests else ("FAIL" if failed else "PASS")
        statuses[req] = status
        ok &= status == "PASS"
        detail = f"backend {sum(r['outcome'] == 'passed' for r in backend)}/{len(backend)}  e2e {sum(r['outcome'] == 'passed' for r in e2e)}/{len(e2e)}"
        print(f"{req:<9} {status:<8} {detail}")
        for r in failed:
            print(f"          ✗ [{r['project']}] {r['full']}")

    untagged = [r for r in results if not r["ids"]]
    unknown = sorted({i for r in results for i in r["ids"]} - set(requirement_ids))
    print("\n=== Suites ===")
    groups: dict[str, list[dict]] = defaultdict(list)
    for r in results:
        groups[f"{r['suite']}:{r['project']}"].append(r)
    for group, items in sorted(groups.items()):
        passed = sum(r["outcome"] == "passed" for r in items)
        failed = sum(r["outcome"] == "failed" for r in items)
        skipped = sum(r["outcome"] == "skipped" for r in items)
        print(f"{group:<26} passed {passed:>4}  failed {failed:>3}  skipped {skipped:>3}")
        ok &= failed == 0
    if untagged:
        ok = False
        print("\nTests without a requirement ID:", *[r["full"] for r in untagged], sep="\n  ")
    if unknown:
        ok = False
        print("\nIDs used by tests but absent from the matrix:", ", ".join(unknown))
    total = len([r for r in results if r["outcome"] != "skipped"])
    print(f"\nRequirements: {sum(s == 'PASS' for s in statuses.values())}/{len(statuses)} PASS — tests run: {total} — {'GREEN' if ok else 'RED'}")

    if args.write:
        new_lines = []
        for line, match in zip(lines, rows):
            if match:
                req = f"{match.group(1)}-{match.group(2)}"
                cells = line.split(" | ")
                names = sorted({short(r) for r in by_id.get(req, [])})
                projects = sorted({r["project"] for r in by_id.get(req, []) if r["suite"] == "e2e"})
                tests_cell = "<br>".join(names) or "—"
                if projects:
                    tests_cell += f"<br>(e2e on {', '.join(projects)})"
                cells[2] = tests_cell
                cells[3] = statuses[req]
                line = " | ".join(cells)
            new_lines.append(line)
        matrix.write_text("\n".join(new_lines) + "\n")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
