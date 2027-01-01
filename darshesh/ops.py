"""દર્શેશના સામાન્ય નિયમો — સંખ્યા, શબ્દ, સરખામણી અને છાપવાની રીત.

Shared value rules used by both the tree-walking evaluator and the bytecode VM.
"""
from __future__ import annotations

from .errors import DarsheshRuntimeError


def truthy(v) -> bool:
    return bool(v)


def need_number(v, line: int, op: str) -> None:
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        raise DarsheshRuntimeError(line, f"'{op}' માટે સંખ્યા જોઈએ.")


def binop(op: str, left, right, line: int):
    if op == "+":
        if isinstance(left, str) and isinstance(right, str):
            return left + right
        if isinstance(left, str) or isinstance(right, str):
            raise DarsheshRuntimeError(line, "શબ્દ અને સંખ્યા ભેગા ન થાય.",
                                       "બંનેને શબ્દ બનાવો કે બંને સંખ્યા રાખો.")
        need_number(left, line, op)
        need_number(right, line, op)
        return left + right

    if op in ("-", "*", "/", "%"):
        need_number(left, line, op)
        need_number(right, line, op)
        if op == "-":
            return left - right
        if op == "*":
            return left * right
        if right == 0:
            raise DarsheshRuntimeError(line, "શૂન્યથી ભાગ ન થાય.",
                                       "ભાગ આપતા પહેલા ચકાસો કે સંખ્યા શૂન્ય નથી.")
        return left / right if op == "/" else left % right

    if op == "==":
        return left == right
    if op == "!=":
        return left != right

    if op in ("<", ">", "<=", ">="):
        if not (isinstance(left, str) and isinstance(right, str)):
            need_number(left, line, op)
            need_number(right, line, op)
        if op == "<":
            return left < right
        if op == ">":
            return left > right
        if op == "<=":
            return left <= right
        return left >= right

    raise DarsheshRuntimeError(line, f"'{op}' હજુ નથી.")


def show(v, depth: int = 0) -> str:
    if depth > 40:
        return "..."
    if v is None:
        return "શૂન્ય"
    if v is True:
        return "સાચું"
    if v is False:
        return "ખોટું"
    if isinstance(v, float) and v.is_integer():
        return str(int(v))
    if isinstance(v, list):
        return "[" + ", ".join(show(i, depth + 1) for i in v) + "]"
    if isinstance(v, dict):
        return "{" + ", ".join(f"{k}: {show(x, depth + 1)}" for k, x in v.items()) + "}"
    return str(v)
