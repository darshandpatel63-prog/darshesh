"""દર્શેશ પાનું (વેબ UI) — તબક્કો 7.

A program builds a small web page out of blocks:

    માનો પ = પાનું("મારું પાનું")
    પ.શીર્ષક("નમસ્તે")
    પ.લખાણ("આ દર્શેશ થી બનેલું પાનું છે.")
    પ.યાદી(["એક", "બે"])
    પ.કોષ્ટક([["નામ", "ઉંમર"], ["દર્શન", 20]])
    પ.બટન("વધુ જાણો", "https://example.com")
    પ.દેખાડો()

The blocks are plain data. The browser playground shows them in a sandboxed
frame; the command line can save the same page as one HTML file (`--html`).
Every piece of text is escaped, and a link must be http(s), mailto or a
relative path — `javascript:` and other schemes are refused.
"""
from __future__ import annotations

from .errors import DarsheshRuntimeError
from .ops import show

MAX_BLOCKS = 200
MAX_TEXT = 2000
MAX_ITEMS = 200
MAX_ROWS = 100
MAX_COLS = 20

SAFE_SCHEMES = ("https://", "http://", "mailto:")

STYLE_LINES = [
    "  body { margin: 0; padding: 24px; font-family: 'Noto Sans Gujarati', system-ui, sans-serif; "
    "line-height: 1.6; color: #1a1a1a; background: #ffffff; }",
    "  main { max-width: 720px; margin: 0 auto; }",
    "  h1 { font-size: 1.9rem; margin: 0 0 16px; }",
    "  h2 { font-size: 1.3rem; margin: 24px 0 8px; }",
    "  p { margin: 0 0 12px; }",
    "  ul { margin: 0 0 12px; padding-left: 22px; }",
    "  table { border-collapse: collapse; margin: 0 0 12px; }",
    "  th, td { border: 1px solid #d0d0d0; padding: 6px 10px; text-align: left; }",
    "  th { background: #f4f4f4; }",
    "  a.button { display: inline-block; padding: 8px 16px; border-radius: 8px; "
    "background: #1f4e79; color: #ffffff; text-decoration: none; }",
]

STYLE = "\n" + "\n".join(STYLE_LINES) + "\n"


def esc(text: str) -> str:
    """HTML માં સુરક્ષિત રીતે મુકવા માટે ટેક્સ્ટ સાફ કરે."""
    return (text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
            .replace('"', "&quot;").replace("'", "&#39;"))


def _text(v, line: int) -> str:
    s = show(v)
    if len(s) > MAX_TEXT:
        raise DarsheshRuntimeError(line, f"એક લખાણ {MAX_TEXT} અક્ષરથી લાંબું ન ચાલે.",
                                   "લખાણ ટૂંકું કરો કે ટુકડામાં વહેંચો.")
    return s


def _link(v, line: int) -> str:
    s = show(v)
    if "\\" in s or "\n" in s or "\r" in s or "\t" in s:
        # બ્રાઉઝર \ ને / ગણે છે, એટલે "/\evil" એ "//evil" જેવું બની જાય
        raise DarsheshRuntimeError(line, f"'{s}' લિંક સુરક્ષિત નથી.",
                                   "લિંકમાં \\ કે નવી લીટી ન ચાલે.")
    if s.startswith(SAFE_SCHEMES):
        return s
    if s.startswith("#") or (s.startswith("/") and not s.startswith("//")):
        return s
    raise DarsheshRuntimeError(line, f"'{s}' લિંક સુરક્ષિત નથી.",
                               "લિંક https://, http://, mailto:, # કે / થી શરૂ થવી જોઈએ.")


class Page:
    """પાનું — વેબ પાનાનું ઢાંચું."""

    __slots__ = ("data",)

    def __init__(self, data: dict):
        self.data = data

    def __repr__(self) -> str:
        return "<પાનું>"

    def _add(self, block: dict, line: int) -> None:
        blocks = self.data["બ્લોક"]
        if len(blocks) >= MAX_BLOCKS:
            raise DarsheshRuntimeError(line, f"પાના પર {MAX_BLOCKS} થી વધુ ભાગ ન ચાલે.",
                                       "ભાગ ઘટાડો કે બીજું પાનું બનાવો.")
        blocks.append(block)

    def call(self, name: str, args: list, line: int):
        if name == "શીર્ષક":
            if len(args) != 1:
                raise DarsheshRuntimeError(line, f"'શીર્ષક' ને 1 દલીલ જોઈએ, પણ {len(args)} મળી.")
            self._add({"કિસ્મ": "h2", "શબ્દ": _text(args[0], line)}, line)
            return None

        if name == "લખાણ":
            if len(args) != 1:
                raise DarsheshRuntimeError(line, f"'લખાણ' ને 1 દલીલ જોઈએ, પણ {len(args)} મળી.")
            self._add({"કિસ્મ": "p", "શબ્દ": _text(args[0], line)}, line)
            return None

        if name == "યાદી":
            if len(args) != 1:
                raise DarsheshRuntimeError(line, f"'યાદી' ને 1 દલીલ જોઈએ, પણ {len(args)} મળી.",
                                           "યાદી([\"એક\", \"બે\"]).")
            if not isinstance(args[0], list):
                raise DarsheshRuntimeError(line, "યાદી ને પહેલી દલીલ યાદી જોઈએ.",
                                           "યાદી([\"એક\", \"બે\"]).")
            if len(args[0]) > MAX_ITEMS:
                raise DarsheshRuntimeError(line, f"યાદીમાં {MAX_ITEMS} થી વધુ વસ્તુ ન ચાલે.")
            items = [_text(x, line) for x in args[0]]
            self._add({"કિસ્મ": "list", "વસ્તુ": items}, line)
            return None

        if name == "કોષ્ટક":
            if len(args) != 1:
                raise DarsheshRuntimeError(line, f"'કોષ્ટક' ને 1 દલીલ જોઈએ, પણ {len(args)} મળી.",
                                           "કોષ્ટક([[\"નામ\", \"ઉંમર\"], [\"દર્શન\", 20]]).")
            rows = args[0]
            if not isinstance(rows, list) or not rows:
                raise DarsheshRuntimeError(line, "કોષ્ટક ને પંક્તિઓની યાદી જોઈએ.",
                                           "કોષ્ટક([[\"નામ\", \"ઉંમર\"], [\"દર્શન\", 20]]).")
            if len(rows) > MAX_ROWS:
                raise DarsheshRuntimeError(line, f"કોષ્ટકમાં {MAX_ROWS} થી વધુ પંક્તિ ન ચાલે.")
            out_rows = []
            for row in rows:
                if not isinstance(row, list):
                    raise DarsheshRuntimeError(line, "કોષ્ટકની દરેક પંક્તિ યાદી હોવી જોઈએ.")
                if len(row) > MAX_COLS:
                    raise DarsheshRuntimeError(line, f"એક પંક્તિમાં {MAX_COLS} થી વધુ ખાનું ન ચાલે.")
                out_rows.append([_text(c, line) for c in row])
            self._add({"કિસ્મ": "table", "પંક્તિ": out_rows}, line)
            return None

        if name == "બટન":
            if len(args) != 2:
                raise DarsheshRuntimeError(line, f"'બટન' ને 2 દલીલ જોઈએ, પણ {len(args)} મળી.",
                                           "બટન(\"દબાવો\", \"https://...\").")
            self._add({"કિસ્મ": "link", "શબ્દ": _text(args[0], line),
                       "લિંક": _link(args[1], line)}, line)
            return None

        if name == "સાફકરો":
            if args:
                raise DarsheshRuntimeError(line, f"'સાફકરો' ને 0 દલીલ જોઈએ, પણ {len(args)} મળી.")
            del self.data["બ્લોક"][:]
            return None

        if name == "દેખાડો":
            if args:
                raise DarsheshRuntimeError(line, f"'દેખાડો' ને 0 દલીલ જોઈએ, પણ {len(args)} મળી.")
            return None

        raise DarsheshRuntimeError(line, f"પાના પર '{name}' નામનું કામ નથી.",
                                   "શીર્ષક, લખાણ, યાદી, કોષ્ટક, બટન, સાફકરો કે દેખાડો વાપરો.")


def to_html(page: dict) -> str:
    """પાનાના ભાગોને એક સાદી HTML ફાઇલમાં ફેરવે."""
    out = [
        "<!doctype html>",
        '<html lang="gu">',
        "<head>",
        '<meta charset="utf-8">',
        '<meta name="viewport" content="width=device-width, initial-scale=1">',
        f"<title>{esc(page['શીર્ષક'])}</title>",
        "<style>" + STYLE + "</style>",
        "</head>",
        "<body>",
        "<main>",
        f"<h1>{esc(page['શીર્ષક'])}</h1>",
    ]

    for block in page["બ્લોક"]:
        k = block["કિસ્મ"]
        if k == "h2":
            out.append(f"<h2>{esc(block['શબ્દ'])}</h2>")
        elif k == "p":
            out.append(f"<p>{esc(block['શબ્દ'])}</p>")
        elif k == "list":
            out.append("<ul>")
            out.extend(f"  <li>{esc(item)}</li>" for item in block["વસ્તુ"])
            out.append("</ul>")
        elif k == "table":
            rows = block["પંક્તિ"]
            out.append("<table>")
            out.append("<thead>")
            out.append("  <tr>" + "".join(f"<th>{esc(c)}</th>" for c in rows[0]) + "</tr>")
            out.append("</thead>")
            if len(rows) > 1:
                out.append("<tbody>")
                for row in rows[1:]:
                    out.append("  <tr>" + "".join(f"<td>{esc(c)}</td>" for c in row) + "</tr>")
                out.append("</tbody>")
            out.append("</table>")
        elif k == "link":
            out.append(f'<a class="button" href="{esc(block["લિંક"])}">{esc(block["શબ્દ"])}</a>')

    out += ["</main>", "</body>", "</html>"]
    return "\n".join(out) + "\n"
