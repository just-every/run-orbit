"""Run a foreground RER command in a Linux container with a non-reaping init."""

import ctypes
import os
import signal
import subprocess
import sys


def main(command):
    if not command or sys.platform != "linux":
        sys.exit("Usage on Linux: python3 scripts/run-with-subreaper.py COMMAND [ARG ...]")

    libc = ctypes.CDLL(None, use_errno=True)
    pr_set_child_subreaper = 36
    if libc.prctl(pr_set_child_subreaper, 1, 0, 0, 0):
        raise OSError(ctypes.get_errno(), "Could not register a child subreaper")

    child = subprocess.Popen(command)

    def forward(signum, _frame):
        if child.returncode is None:
            child.send_signal(signum)

    for signum in (signal.SIGINT, signal.SIGTERM):
        signal.signal(signum, forward)

    while True:
        try:
            pid, status = os.wait()
        except ChildProcessError:
            break
        if pid == child.pid:
            child.returncode = os.waitstatus_to_exitcode(status)

    code = child.returncode
    return code if code >= 0 else 128 - code


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
