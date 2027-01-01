"""દર્શેશની ભૂલો — ચાલતી વખતે મળતી ભૂલ."""
from __future__ import annotations

from .engine import Issue


class DarsheshRuntimeError(Exception):
    def __init__(self, line: int, message: str, hint: str | None = None):
        super().__init__(message)
        self.line = line
        self.message = message
        self.hint = hint

    def as_issue(self) -> Issue:
        return Issue(self.line, 1, self.message, self.hint, kind="ચાલાકી")
