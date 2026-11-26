"""V.1 eliminatory: no error, warning or notice on the server side.

run.sh dumps the logs of the app containers after both suites ran (every
scenario above, including the attacks) and runs this file last.
"""
import os
import re

import pytest

from conftest import OUT

LOGS = OUT / "app-logs.txt"
BAD = re.compile(r"Traceback \(most recent call last\)|\b(ERROR|CRITICAL|WARNING|WARN|FATAL)\b|\[(error|crit|alert|emerg|warn)\]")


@pytest.mark.skipif(os.environ.get("QA_PHASE") != "logs", reason="runs after both suites (run.sh phase 3)")
def test_ELIM_2_ELIM_7_server_logs_have_no_errors_warnings_or_tracebacks():
    lines = LOGS.read_text(errors="replace").splitlines()
    assert len(lines) > 50, "logs were not collected"
    for service in ("user-service", "torrent-service", "nextjs", "nginx"):
        assert any(line.startswith(service) for line in lines), f"no log lines from {service}"
    offending = [line for line in lines if BAD.search(line)]
    assert not offending, "\n".join(offending[:40])
