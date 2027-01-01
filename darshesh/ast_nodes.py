"""દર્શેશ વૃક્ષ (AST) ના ભાગો."""
from __future__ import annotations

from dataclasses import dataclass, field


@dataclass
class Node:
    line: int


@dataclass
class Number(Node):
    value: object


@dataclass
class String(Node):
    value: str


@dataclass
class Name(Node):
    name: str


@dataclass
class Bool(Node):
    value: bool


@dataclass
class Null(Node):
    pass


@dataclass
class ListLit(Node):
    items: list


@dataclass
class MapLit(Node):
    pairs: list


@dataclass
class BinOp(Node):
    op: str
    left: Node
    right: Node


@dataclass
class UnOp(Node):
    op: str
    operand: Node


@dataclass
class Call(Node):
    callee: Node
    args: list


@dataclass
class Member(Node):
    object: Node
    name: str


@dataclass
class SetMember(Node):
    object: Node
    name: str
    value: Node


@dataclass
class Class(Node):
    name: str
    methods: list


@dataclass
class New(Node):
    class_name: str
    args: list


@dataclass
class Let(Node):
    name: str
    value: Node


@dataclass
class If(Node):
    cond: Node
    then: list
    orelse: list = field(default_factory=list)


@dataclass
class While(Node):
    cond: Node
    body: list


@dataclass
class ForEach(Node):
    var: str
    iterable: Node
    body: list


@dataclass
class Func(Node):
    name: str
    params: list
    body: list


@dataclass
class Return(Node):
    value: Node | None


@dataclass
class ExprStmt(Node):
    expr: Node
