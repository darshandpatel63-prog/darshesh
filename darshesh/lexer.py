"""દર્શેશ લેક્સર — ગુજરાતી કોડને ટોકનમાં તોડે છે.

Lexer: turns Gujarati source text into tokens.
"""
from __future__ import annotations

import unicodedata
from dataclasses import dataclass

KEYWORDS = {
    "માનો", "જો", "તો", "નહીંતર", "જ્યાં", "સુધી", "દરેક", "માટે",
    "કામ", "પાછું", "વર્ગ", "સાચું", "ખોટું", "શૂન્ય",
    "અને", "અથવા", "નહીં", "નવો",
}

TWO_CHAR_OPS = {"==", "!=", "<=", ">="}
ONE_CHAR_OPS = set("+-*/%=<>(){}[],:.")

ESCAPES = {"n": "\n", "t": "\t", '"': '"', "\\": "\\"}


@dataclass(frozen=True)
class Token:
    kind: str
    value: object
    line: int
    col: int

    def __repr__(self) -> str:  # short, readable test output
        return f"{self.kind}({self.value!r})@{self.line}:{self.col}"


@dataclass
class LexError:
    line: int
    col: int
    message: str
    hint: str | None = None


def _is_mark(ch: str) -> bool:
    """Gujarati matras (ા, િ, ુ, ે, ં, ્ ...) are combining marks, not letters."""
    return unicodedata.category(ch).startswith("M")


def _is_name_start(ch: str) -> bool:
    return ch.isalpha() or ch == "_"


def _is_name_char(ch: str) -> bool:
    return ch.isalnum() or ch == "_" or _is_mark(ch)


def _digit_value(ch: str) -> str:
    """Gujarati digits ૦-૯ and Latin digits 0-9 both become ASCII digits."""
    if "0" <= ch <= "9":
        return ch
    return str(unicodedata.digit(ch))


def lex_line(line: str, line_no: int) -> tuple[list[Token], list[LexError]]:
    """Tokenize one source line (no newline character inside)."""
    tokens: list[Token] = []
    errors: list[LexError] = []
    i, n = 0, len(line)

    while i < n:
        ch = line[i]

        if ch in " \t\r":
            i += 1
            continue

        if ch == "#":                      # ટિપ્પણી / comment
            break

        if ch == '"':                      # શબ્દ / string
            j = i + 1
            buf: list[str] = []
            closed = False
            while j < n:
                if line[j] == "\\" and j + 1 < n:
                    buf.append(ESCAPES.get(line[j + 1], line[j + 1]))
                    j += 2
                    continue
                if line[j] == '"':
                    closed = True
                    break
                buf.append(line[j])
                j += 1
            if not closed:
                errors.append(LexError(line_no, i + 1, "શબ્દ બંધ થયો નથી (\" ખૂટે છે).",
                                       'લીટીના અંતે " ઉમેરો.'))
                break
            tokens.append(Token("STRING", "".join(buf), line_no, i + 1))
            i = j + 1
            continue

        if ch.isdigit():                   # સંખ્યા / number
            j = i
            while j < n and line[j].isdigit():
                j += 1
            is_float = False
            if j + 1 < n and line[j] == "." and line[j + 1].isdigit():
                is_float = True
                j += 1
                while j < n and line[j].isdigit():
                    j += 1
            if j - i > 60:                 # Python 3.12 int() લિમિટથી બચો
                errors.append(LexError(line_no, i + 1,
                                       "સંખ્યા ઘણી મોટી છે (60 અંકથી વધુ ન ચાલે)."))
                i = j
                continue
            raw = "".join(_digit_value(c) if c.isdigit() else c for c in line[i:j])
            value = float(raw) if is_float else int(raw)
            tokens.append(Token("NUMBER", value, line_no, i + 1))
            i = j
            continue

        if _is_name_start(ch):             # નામ કે કીવર્ડ / name or keyword
            j = i
            while j < n and _is_name_char(line[j]):
                j += 1
            word = line[i:j]
            kind = "KW" if word in KEYWORDS else "NAME"
            tokens.append(Token(kind, word, line_no, i + 1))
            i = j
            continue

        two = line[i:i + 2]
        if two in TWO_CHAR_OPS:
            tokens.append(Token("OP", two, line_no, i + 1))
            i += 2
            continue

        if ch in ONE_CHAR_OPS:
            tokens.append(Token("OP", ch, line_no, i + 1))
            i += 1
            continue

        errors.append(LexError(line_no, i + 1, f"આ ચિહ્ન કોડમાં ન ચાલે: {ch!r}"))
        i += 1

    return tokens, errors
