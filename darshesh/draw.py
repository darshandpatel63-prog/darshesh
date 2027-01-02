"""દર્શેશ ચિત્ર (2D) — ચિત્રફલક અને આકાર.

Drawing is recorded as a list of plain shapes. The browser playground paints them on
a canvas; the CLI can write the same list as an SVG file.
"""
from __future__ import annotations

from .errors import DarsheshRuntimeError
from .ops import show

COLOURS = {
    "લાલ": "#e53935",
    "લીલો": "#43a047",
    "વાદળી": "#1e88e5",
    "પીળો": "#fdd835",
    "કાળો": "#111111",
    "સફેદ": "#ffffff",
    "કેસરી": "#f2a03d",
    "જાંબલી": "#8e24aa",
    "ગુલાબી": "#ec407a",
    "ભૂરો": "#1f4e79",
    "આકાશી": "#4fc3f7",
    "ભૂખરો": "#9e9e9e",
}


def colour(name, line: int) -> str:
    if isinstance(name, str):
        if name.startswith("#") and len(name) in (4, 7):
            return name
        if name in COLOURS:
            return COLOURS[name]
    raise DarsheshRuntimeError(
        line, f"'{show(name)}' રંગ ઓળખાતો નથી.",
        "લાલ, લીલો, વાદળી, પીળો, કાળો, સફેદ, કેસરી, જાંબલી, ગુલાબી, ભૂરો, આકાશી, ભૂખરો કે #rrggbb વાપરો.")


def _num(v, line: int, what: str):
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        raise DarsheshRuntimeError(line, f"'{what}' માટે સંખ્યા જોઈએ.")
    return v


def _count(args, n, line, name):
    if len(args) != n:
        raise DarsheshRuntimeError(line, f"'{name}' ને {n} દલીલ જોઈએ, પણ {len(args)} મળી.",
                                   "દલીલોની સંખ્યા મેળવો.")


class Canvas:
    """ચિત્રફલક — આકારો એક યાદીમાં ભેગા કરે."""

    __slots__ = ("w", "h", "shapes")

    def __init__(self, w: float, h: float, shapes: list):
        self.w = w
        self.h = h
        self.shapes = shapes

    def __repr__(self) -> str:
        return "<ચિત્રફલક>"

    def call(self, name: str, args: list, line: int):
        if name == "લંબચોરસ":
            _count(args, 5, line, name)
            x, y, w, h = (_num(a, line, name) for a in args[:4])
            self.shapes.append({"કિસ્મ": "rect", "x": x, "y": y, "w": w, "h": h,
                                "રંગ": colour(args[4], line)})
            return None

        if name == "વર્તુળ":
            _count(args, 4, line, name)
            x, y, r = (_num(a, line, name) for a in args[:3])
            self.shapes.append({"કિસ્મ": "circle", "x": x, "y": y, "r": r,
                                "રંગ": colour(args[3], line)})
            return None

        if name == "રેખા":
            _count(args, 5, line, name)
            x1, y1, x2, y2 = (_num(a, line, name) for a in args[:4])
            self.shapes.append({"કિસ્મ": "line", "x1": x1, "y1": y1, "x2": x2, "y2": y2,
                                "રંગ": colour(args[4], line)})
            return None

        if name == "લખાણ":
            if len(args) not in (4, 5):
                raise DarsheshRuntimeError(line, "'લખાણ' ને 4 કે 5 દલીલ જોઈએ.",
                                           "લખાણ(x, y, શબ્દ, રંગ) અથવા લખાણ(x, y, શબ્દ, રંગ, માપ).")
            x, y = _num(args[0], line, name), _num(args[1], line, name)
            size = _num(args[4], line, name) if len(args) == 5 else 16
            self.shapes.append({"કિસ્મ": "text", "x": x, "y": y, "શબ્દ": show(args[2]),
                                "રંગ": colour(args[3], line), "માપ": size})
            return None

        if name == "ભરો":
            _count(args, 1, line, name)
            self.shapes.append({"કિસ્મ": "bg", "રંગ": colour(args[0], line),
                                "w": self.w, "h": self.h})
            return None

        if name == "સાફકરો":
            del self.shapes[:]
            return None

        if name == "દેખાડો":
            return None

        raise DarsheshRuntimeError(line, f"ચિત્રફલક પર '{name}' નામનું કામ નથી.",
                                   "લંબચોરસ, વર્તુળ, રેખા, લખાણ, ભરો, સાફકરો કે દેખાડો વાપરો.")


def to_svg(shapes: list, width: float, height: float) -> str:
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" '
           f'viewBox="0 0 {width} {height}">']
    for s in shapes:
        k = s["કિસ્મ"]
        if k == "bg":
            out.append(f'  <rect x="0" y="0" width="{s["w"]}" height="{s["h"]}" fill="{s["રંગ"]}"/>')
        elif k == "rect":
            out.append(f'  <rect x="{s["x"]}" y="{s["y"]}" width="{s["w"]}" height="{s["h"]}" '
                       f'fill="{s["રંગ"]}"/>')
        elif k == "circle":
            out.append(f'  <circle cx="{s["x"]}" cy="{s["y"]}" r="{s["r"]}" fill="{s["રંગ"]}"/>')
        elif k == "line":
            out.append(f'  <line x1="{s["x1"]}" y1="{s["y1"]}" x2="{s["x2"]}" y2="{s["y2"]}" '
                       f'stroke="{s["રંગ"]}" stroke-width="2"/>')
        elif k == "text":
            word = (str(s["શબ્દ"]).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;"))
            out.append(f'  <text x="{s["x"]}" y="{s["y"]}" fill="{s["રંગ"]}" '
                       f'font-size="{s["માપ"]}" font-family="Noto Sans Gujarati, sans-serif">'
                       f'{word}</text>')
    out.append("</svg>")
    return "\n".join(out) + "\n"
