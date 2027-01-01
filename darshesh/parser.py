"""દર્શેશ પાર્સર — ટોકનમાંથી વૃક્ષ બનાવે છે અને ભૂલ મળે તો પણ આગળ વાંચતું રહે છે.

Parser: builds the AST. On a syntax error it records the error and recovers at the
next statement boundary, so one run reports **every** syntax error in the file.
"""
from __future__ import annotations

from dataclasses import dataclass

from . import ast_nodes as A
from .lexer import Token


@dataclass
class ParseError:
    line: int
    col: int
    message: str
    hint: str | None = None


class _Fail(Exception):
    """Internal: raised inside the parser, turned into a ParseError."""

    def __init__(self, message: str, token: Token, hint: str | None = None):
        super().__init__(message)
        self.message = message
        self.token = token
        self.hint = hint


class Parser:
    MAX_DEPTH = 100

    def __init__(self, tokens: list[Token]):
        self.toks = tokens
        self.i = 0
        self.errors: list[ParseError] = []
        self.depth = 0

    # ---------- helpers ----------
    def peek(self, k: int = 0) -> Token:
        j = self.i + k
        return self.toks[j] if j < len(self.toks) else self.toks[-1]

    def at_end(self) -> bool:
        return self.peek().kind == "EOF"

    def advance(self) -> Token:
        t = self.peek()
        if t.kind != "EOF":
            self.i += 1
        return t

    def check(self, kind: str, value=None) -> bool:
        t = self.peek()
        return t.kind == kind and (value is None or t.value == value)

    def accept(self, kind: str, value=None):
        if self.check(kind, value):
            return self.advance()
        return None

    def expect(self, kind: str, value=None, what: str = "") -> Token:
        t = self.peek()
        if t.kind == kind and (value is None or t.value == value):
            return self.advance()
        found = "લીટીનો અંત" if t.kind == "NEWLINE" else repr(t.value)
        raise _Fail(f"{what or value or kind} જોઈએ, પણ {found} મળ્યું.", t)

    def skip_newlines(self) -> None:
        while self.check("NEWLINE"):
            self.advance()

    # ---------- recovery ----------
    def recover(self) -> None:
        """Skip to the next statement boundary so reading can continue."""
        depth = 0
        while not self.at_end():
            t = self.peek()
            if t.kind == "NEWLINE" and depth == 0:
                self.advance()
                return
            if t.kind == "OP" and t.value == "}":
                if depth == 0:
                    return
                depth -= 1
            elif t.kind == "OP" and t.value == "{":
                depth += 1
            self.advance()

    # ---------- program ----------
    def program(self) -> list:
        stmts = []
        while not self.at_end():
            self.skip_newlines()
            if self.at_end():
                break
            if self.check("OP", "}"):
                self.errors.append(ParseError(self.peek().line, self.peek().col,
                                              "વધારાનું } મળ્યું.", "આ } દૂર કરો."))
                self.advance()
                continue
            try:
                stmts.append(self.statement())
            except _Fail as e:
                self.errors.append(ParseError(e.token.line, e.token.col, e.message, e.hint))
                self.recover()
        return stmts

    def block(self) -> list:
        self.expect("OP", "{", "{" )
        stmts = []
        while True:
            self.skip_newlines()
            if self.check("OP", "}") or self.at_end():
                break
            try:
                stmts.append(self.statement())
            except _Fail as e:
                self.errors.append(ParseError(e.token.line, e.token.col, e.message, e.hint))
                self.recover()
        if not self.check("OP", "}"):
            t = self.peek()
            raise _Fail("બ્લોક બંધ થયો નથી: } ખૂટે છે.", t, "બ્લોકના અંતે } ઉમેરો.")
        self.advance()
        return stmts

    # ---------- statements ----------
    def statement(self):
        t = self.peek()
        if t.kind == "KW" and t.value == "માનો":
            return self.let_stmt()
        if t.kind == "KW" and t.value == "જો":
            return self.if_stmt()
        if t.kind == "KW" and t.value == "જ્યાં":
            return self.while_stmt()
        if t.kind == "KW" and t.value == "દરેક":
            return self.for_stmt()
        if t.kind == "KW" and t.value == "કામ":
            return self.func_stmt()
        if t.kind == "KW" and t.value == "પાછું":
            self.advance()
            if self.check("NEWLINE") or self.at_end() or self.check("OP", "}"):
                return A.Return(t.line, None)
            return A.Return(t.line, self.expr())
        if t.kind == "KW" and t.value == "વર્ગ":
            return self.class_stmt()

        expr = self.expr()
        if self.check("OP", "="):
            eq = self.advance()
            value = self.expr()
            self.end_of_statement()
            if not isinstance(expr, A.Member):
                raise _Fail("'=' ની ડાબે ફક્ત વસ્તુનો ભાગ લખાય (જેમ કે સ્વ.x).", eq)
            return A.SetMember(expr.line, expr.object, expr.name, value)
        node = A.ExprStmt(t.line, expr)
        self.end_of_statement()
        return node

    def class_stmt(self):
        kw = self.advance()
        name = self.expect("NAME", None, "વર્ગનું નામ")
        self.expect("OP", "{", "{")
        methods = []
        while True:
            self.skip_newlines()
            if self.check("OP", "}") or self.at_end():
                break
            if self.check("KW", "કામ"):
                try:
                    methods.append(self.func_stmt())
                except _Fail as e:
                    self.errors.append(ParseError(e.token.line, e.token.col, e.message, e.hint))
                    self.recover()
            else:
                t = self.peek()
                self.errors.append(ParseError(t.line, t.col, "વર્ગમાં ફક્ત કામ (method) લખાય.",
                                              "દરેક ભાગને  કામ નામ() { }  માં લખો."))
                self.recover()
        if not self.check("OP", "}"):
            t = self.peek()
            raise _Fail("વર્ગ બંધ થયો નથી: } ખૂટે છે.", t, "વર્ગના અંતે } ઉમેરો.")
        self.advance()
        return A.Class(kw.line, name.value, methods)

    def end_of_statement(self) -> None:
        if self.check("NEWLINE"):
            self.advance()
        elif self.at_end() or self.check("OP", "}"):
            pass
        else:
            t = self.peek()
            raise _Fail(f"લીટી પૂરી થઈ નથી — વધારાનું {t.value!r} મળ્યું.", t,
                        "લીટીના અંતે નવી લીટી કરો.")

    def let_stmt(self):
        kw = self.advance()
        name = self.expect("NAME", None, "ચલનું નામ")
        self.expect("OP", "=", "=")
        value = self.expr()
        self.end_of_statement()
        return A.Let(kw.line, name.value, value)

    def if_stmt(self):
        kw = self.advance()
        cond = self.expr()
        self.expect("KW", "તો", "તો")
        then = self.block()
        orelse = []
        save = self.i
        self.skip_newlines()
        if self.check("KW", "નહીંતર"):
            self.advance()
            if self.check("KW", "જો"):          # નહીંતર જો
                orelse = [self.if_stmt()]
            else:
                orelse = self.block()
        else:
            self.i = save
        return A.If(kw.line, cond, then, orelse)

    def while_stmt(self):
        kw = self.advance()
        self.expect("KW", "સુધી", "સુધી")
        cond = self.expr()
        body = self.block()
        return A.While(kw.line, cond, body)

    def for_stmt(self):
        kw = self.advance()
        var = self.expect("NAME", None, "દરેક પછી ચલનું નામ")
        self.expect("KW", "માટે", "માટે")
        it = self.expr()
        body = self.block()
        return A.ForEach(kw.line, var.value, it, body)

    def func_stmt(self):
        kw = self.advance()
        name = self.expect("NAME", None, "કામનું નામ")
        self.expect("OP", "(", "(")
        params = []
        if not self.check("OP", ")"):
            while True:
                p = self.expect("NAME", None, "પરિમાણનું નામ")
                params.append(p.value)
                if not self.accept("OP", ","):
                    break
        self.expect("OP", ")", ")")
        body = self.block()
        return A.Func(kw.line, name.value, params, body)

    # ---------- expressions ----------
    def _enter(self) -> None:
        self.depth += 1
        if self.depth > self.MAX_DEPTH:
            self.depth -= 1
            raise _Fail("કૌંસ કે ઓપરેટર ઘણા ઊંડા છે (મર્યાદા 100).", self.peek(),
                        "આ લીટીને નાના ટુકડામાં તોડો.")

    def expr(self):
        self._enter()
        try:
            return self.or_expr()
        finally:
            self.depth -= 1

    def or_expr(self):
        node = self.and_expr()
        while self.check("KW", "અથવા"):
            op = self.advance()
            node = A.BinOp(op.line, "અથવા", node, self.and_expr())
        return node

    def and_expr(self):
        node = self.cmp_expr()
        while self.check("KW", "અને"):
            op = self.advance()
            node = A.BinOp(op.line, "અને", node, self.cmp_expr())
        return node

    def cmp_expr(self):
        node = self.add_expr()
        while self.peek().kind == "OP" and self.peek().value in ("==", "!=", "<", ">", "<=", ">="):
            op = self.advance()
            node = A.BinOp(op.line, op.value, node, self.add_expr())
        return node

    def add_expr(self):
        node = self.mul_expr()
        while self.peek().kind == "OP" and self.peek().value in ("+", "-"):
            op = self.advance()
            node = A.BinOp(op.line, op.value, node, self.mul_expr())
        return node

    def mul_expr(self):
        node = self.unary()
        while self.peek().kind == "OP" and self.peek().value in ("*", "/", "%"):
            op = self.advance()
            node = A.BinOp(op.line, op.value, node, self.unary())
        return node

    def unary(self):
        self._enter()
        try:
            return self._unary()
        finally:
            self.depth -= 1

    def _unary(self):
        t = self.peek()
        if t.kind == "OP" and t.value == "-":
            self.advance()
            return A.UnOp(t.line, "-", self.unary())
        if t.kind == "KW" and t.value == "નહીં":
            self.advance()
            return A.UnOp(t.line, "નહીં", self.unary())
        return self.primary()

    def primary(self):
        return self.postfix(self.primary_base())

    def postfix(self, node):
        while True:
            if self.check("OP", "."):
                self.advance()
                name = self.expect("NAME", None, "વસ્તુનું નામ")
                node = A.Member(node.line, node, name.value)
            elif self.check("OP", "("):
                self.advance()
                args = []
                if not self.check("OP", ")"):
                    while True:
                        args.append(self.expr())
                        if not self.accept("OP", ","):
                            break
                self.expect("OP", ")", ")")
                node = A.Call(node.line, node, args)
            else:
                return node

    def primary_base(self):
        t = self.peek()

        if t.kind == "NUMBER":
            self.advance()
            return A.Number(t.line, t.value)
        if t.kind == "STRING":
            self.advance()
            return A.String(t.line, t.value)
        if t.kind == "KW" and t.value == "સાચું":
            self.advance()
            return A.Bool(t.line, True)
        if t.kind == "KW" and t.value == "ખોટું":
            self.advance()
            return A.Bool(t.line, False)
        if t.kind == "KW" and t.value == "શૂન્ય":
            self.advance()
            return A.Null(t.line)

        if t.kind == "NAME":
            self.advance()
            return A.Name(t.line, t.value)

        if t.kind == "KW" and t.value == "નવો":
            self.advance()
            name = self.expect("NAME", None, "વર્ગનું નામ")
            args = []
            if self.check("OP", "("):
                self.advance()
                if not self.check("OP", ")"):
                    while True:
                        args.append(self.expr())
                        if not self.accept("OP", ","):
                            break
                self.expect("OP", ")", ")")
            return A.New(t.line, name.value, args)

        if t.kind == "OP" and t.value == "(":
            self.advance()
            node = self.expr()
            self.expect("OP", ")", ")")
            return node

        if t.kind == "OP" and t.value == "[":
            self.advance()
            items = []
            self.skip_newlines()
            if not self.check("OP", "]"):
                while True:
                    items.append(self.expr())
                    if not self.accept("OP", ","):
                        break
                    self.skip_newlines()
            self.expect("OP", "]", "]")
            return A.ListLit(t.line, items)

        if t.kind == "OP" and t.value == "{":
            self.advance()
            pairs = []
            self.skip_newlines()
            if not self.check("OP", "}"):
                while True:
                    k = self.peek()
                    if k.kind == "STRING":
                        key = self.advance().value
                    elif k.kind in ("NAME", "KW"):
                        key = str(self.advance().value)
                    else:
                        raise _Fail("કોષ્ટકમાં કી (નામ કે શબ્દ) જોઈએ.", k)
                    self.expect("OP", ":", ":")
                    pairs.append((key, self.expr()))
                    if not self.accept("OP", ","):
                        break
                    self.skip_newlines()
            self.expect("OP", "}", "}")
            return A.MapLit(t.line, pairs)

        raise _Fail("અહીં એક કિંમત કે ચલ જોઈએ.", t,
                    "આ લીટીમાં શું ખૂટે છે તે જુઓ.")


def parse(tokens: list[Token]) -> tuple[list, list[ParseError]]:
    p = Parser(tokens)
    stmts = p.program()
    return stmts, p.errors
