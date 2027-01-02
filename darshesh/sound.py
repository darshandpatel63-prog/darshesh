"""દર્શેશ ધ્વનિ — સૂરની હાર (તબક્કો 6).

A program builds a track out of notes and rests:

    માનો ધ = ધ્વનિ()
    ધ.સૂર("સા", 0.4)
    ધ.મૌન(0.2)
    ધ.વગાડો()

The track is kept as a plain list of events. The browser playground plays them
with the Web Audio API; the command line can save the same list as a WAV file
(`--wav`).
"""
from __future__ import annotations

import io
import math
import wave
from array import array

from .errors import DarsheshRuntimeError
from .ops import show

# સપ્તક (middle octave, C4 થી B4) — Hz માં
SARGAM = {
    "સા": 261.63,
    "રે": 293.66,
    "ગ": 329.63,
    "મ": 349.23,
    "પ": 392.00,
    "ધ": 440.00,
    "ની": 493.88,
}

MIN_HZ = 20.0
MAX_HZ = 8000.0
MIN_SECONDS = 0.02
MAX_SECONDS = 10.0
MAX_TOTAL = 120.0
DEFAULT_SECONDS = 0.4
SAMPLE_RATE = 22050
AMPLITUDE = 0.35


def _fail(line: int, message: str, hint: str = ""):
    raise DarsheshRuntimeError(line, message, hint)


def _number(v, line: int, what: str) -> float:
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        _fail(line, f"'{what}' માટે સંખ્યા જોઈએ.")
    return float(v)


def _seconds(v, line: int, what: str) -> float:
    n = _number(v, line, what)
    if not (MIN_SECONDS <= n <= MAX_SECONDS):
        _fail(line, f"લંબાઈ {MIN_SECONDS:g} થી {MAX_SECONDS:g} સેકન્ડ વચ્ચે જોઈએ.",
              "ટૂંકો સૂર: 0.2, લાંબો સૂર: 1.0 — એવું લખો.")
    return math.floor(n * 1000 + 0.5) / 1000


def note_hz(name, line: int) -> float:
    """'સા', 'સા+', 'સા-' કે સીધી Hz — બધાનું Hz માં ફેરવે."""
    if isinstance(name, bool):
        _fail(line, f"'{show(name)}' સૂર ઓળખાતો નથી.")
    if isinstance(name, (int, float)):
        hz = float(name)
        if not (MIN_HZ <= hz <= MAX_HZ):
            _fail(line, f"આવર્તન {MIN_HZ:g} થી {MAX_HZ:g} Hz વચ્ચે જોઈએ.",
                  "સાદો સૂર: 440 (ધ).")
        return hz
    if isinstance(name, str):
        text = name.strip()
        octave = 0
        while text.endswith("+") or text.endswith("-"):
            octave += 1 if text[-1] == "+" else -1
            text = text[:-1].strip()
        if text in SARGAM:
            return SARGAM[text] * (2 ** octave)
    _fail(line, f"'{show(name)}' સૂર ઓળખાતો નથી.",
          "સા, રે, ગ, મ, પ, ધ, ની વાપરો — ઊંચો સૂર 'સા+', નીચો 'સા-', કે પછી Hz માં સંખ્યા.")


class Sound:
    """ધ્વનિ — સૂર અને મૌનની હાર."""

    __slots__ = ("events",)

    def __init__(self, events: list):
        self.events = events

    def __repr__(self) -> str:
        return "<ધ્વનિ>"

    def total(self) -> float:
        return math.floor(sum(e["સેકન્ડ"] for e in self.events) * 1000 + 0.5) / 1000

    def _add(self, event: dict, line: int) -> None:
        if self.total() + event["સેકન્ડ"] > MAX_TOTAL:
            _fail(line, f"આખો ટ્રેક {MAX_TOTAL:g} સેકન્ડથી લાંબો થઈ જાય છે.",
                  "સૂર ટૂંકા કરો કે થોડા સૂર કાઢી નાખો.")
        self.events.append(event)

    def call(self, name: str, args: list, line: int):
        if name == "સૂર":
            if len(args) not in (1, 2):
                _fail(line, f"'સૂર' ને 1 કે 2 દલીલ જોઈએ, પણ {len(args)} મળી.",
                      "સૂર(નામ) અથવા સૂર(નામ, લંબાઈ).")
            length = _seconds(args[1], line, "સૂર") if len(args) == 2 else DEFAULT_SECONDS
            first = args[0]
            if isinstance(first, list):
                if not first:
                    _fail(line, "ખાલી યાદીમાં સૂર નથી.", "ઓછામાં ઓછો એક સૂર આપો.")
                for item in first:
                    self._add({"કિસ્મ": "note", "આવર્તન": note_hz(item, line),
                               "સેકન્ડ": length}, line)
            else:
                self._add({"કિસ્મ": "note", "આવર્તન": note_hz(first, line),
                           "સેકન્ડ": length}, line)
            return None

        if name == "મૌન":
            if len(args) != 1:
                _fail(line, f"'મૌન' ને 1 દલીલ જોઈએ, પણ {len(args)} મળી.",
                      "મૌન(લંબાઈ).")
            self._add({"કિસ્મ": "rest", "સેકન્ડ": _seconds(args[0], line, "મૌન")}, line)
            return None

        if name == "વગાડો":
            if args:
                _fail(line, f"'વગાડો' ને 0 દલીલ જોઈએ, પણ {len(args)} મળી.")
            return None

        if name == "સાફકરો":
            if args:
                _fail(line, f"'સાફકરો' ને 0 દલીલ જોઈએ, પણ {len(args)} મળી.")
            del self.events[:]
            return None

        if name == "સમય":
            if args:
                _fail(line, f"'સમય' ને 0 દલીલ જોઈએ, પણ {len(args)} મળી.")
            return self.total()

        _fail(line, f"ધ્વનિ પર '{name}' નામનું કામ નથી.",
              "સૂર, મૌન, વગાડો, સાફકરો કે સમય વાપરો.")


def to_wav(events: list, rate: int = SAMPLE_RATE) -> bytes:
    """સૂરની હારને WAV ફાઇલના બાઇટ્સમાં ફેરવે (16-bit, mono)."""
    frames = array("h")
    peak = int(AMPLITUDE * 32767)
    for ev in events:
        n = int(round(ev["સેકન્ડ"] * rate))
        if ev["કિસ્મ"] != "note" or n <= 0:
            frames.extend(array("h", [0]) * n)
            continue
        hz = ev["આવર્તન"]
        attack = min(int(0.01 * rate), n // 4) or 1
        release = min(int(0.05 * rate), n // 4) or 1
        two_pi = 2.0 * math.pi
        for i in range(n):
            if i < attack:
                env = i / attack
            elif i > n - release:
                env = (n - i) / release
            else:
                env = 1.0
            phase = two_pi * hz * i / rate
            sample = math.sin(phase) + 0.25 * math.sin(2 * phase) + 0.1 * math.sin(3 * phase)
            frames.append(int(max(-1.0, min(1.0, sample * 0.8)) * env * peak))

    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(frames.tobytes())
    return buf.getvalue()
