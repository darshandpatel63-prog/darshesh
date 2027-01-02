"""દર્શેશ ધ્વનિ — ધ્વનિફલક, સૂર અને WAV.

Sound is recorded as a list of notes, the same way drawing is a list of shapes.
The browser playground plays them with WebAudio; the CLI can write a WAV file.
"""
from __future__ import annotations

import io
import math
import struct
import wave

from .errors import DarsheshRuntimeError

NOTES = {
    "સા": 261.63, "રે": 293.66, "ગ": 329.63, "મ": 349.23,
    "પ": 392.00, "ધ": 440.00, "નિ": 493.88,
}

MAX_TOTAL_SECONDS = 60.0
MAX_NOTE_SECONDS = 10.0
MIN_HZ, MAX_HZ = 20.0, 5000.0


def _num(v, line: int, what: str):
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        raise DarsheshRuntimeError(line, f"'{what}' માટે સંખ્યા જોઈએ.")
    return float(v)


def _count(args, n, line, name, lo=None):
    lo = n if lo is None else lo
    if not (lo <= len(args) <= n):
        raise DarsheshRuntimeError(line, f"'{name}' ને {lo} કે {n} દલીલ જોઈએ, પણ {len(args)} મળી.",
                                   "દલીલોની સંખ્યા મેળવો.")


def pitch_of(value, line: int) -> float:
    if isinstance(value, str) and value in NOTES:
        return NOTES[value]
    hz = _num(value, line, "સૂર")
    if hz < MIN_HZ or hz > MAX_HZ:
        raise DarsheshRuntimeError(line, f"સૂર {MIN_HZ:.0f} થી {MAX_HZ:.0f} Hz વચ્ચે જોઈએ.",
                                   "સા, રે, ગ, મ, પ, ધ, નિ કે સંખ્યા (Hz) વાપરો.")
    return hz


class SoundBoard:
    """ધ્વનિફલક — સૂરો એક યાદીમાં ભેગા કરે."""

    __slots__ = ("notes",)

    def __init__(self, notes: list):
        self.notes = notes

    def __repr__(self) -> str:
        return "<ધ્વનિફલક>"

    def total(self) -> float:
        return sum(n["અવધિ"] for n in self.notes)

    def call(self, name: str, args: list, line: int):
        if name == "સૂર":
            _count(args, 3, line, name, lo=2)
            hz = pitch_of(args[0], line)
            dur = _num(args[1], line, name)
            vol = _num(args[2], line, name) if len(args) == 3 else 0.6
            if dur <= 0 or dur > MAX_NOTE_SECONDS:
                raise DarsheshRuntimeError(line, f"અવધિ 0 થી {MAX_NOTE_SECONDS:.0f} સેકન્ડ વચ્ચે જોઈએ.")
            if vol < 0 or vol > 1:
                raise DarsheshRuntimeError(line, "કદ (volume) 0 થી 1 વચ્ચે જોઈએ.")
            if self.total() + dur > MAX_TOTAL_SECONDS:
                raise DarsheshRuntimeError(line, f"આખું ધ્વનિ {MAX_TOTAL_SECONDS:.0f} સેકન્ડથી લાંબું ન ચાલે.")
            self.notes.append({"કિસ્મ": "note", "સ્વર": args[0] if isinstance(args[0], str) else "",
                               "હર્ટ્ઝ": hz, "અવધિ": dur, "કદ": vol})
            return None

        if name == "મૌન":
            _count(args, 1, line, name)
            dur = _num(args[0], line, name)
            if dur <= 0 or dur > MAX_NOTE_SECONDS:
                raise DarsheshRuntimeError(line, f"અવધિ 0 થી {MAX_NOTE_SECONDS:.0f} સેકન્ડ વચ્ચે જોઈએ.")
            if self.total() + dur > MAX_TOTAL_SECONDS:
                raise DarsheshRuntimeError(line, f"આખું ધ્વનિ {MAX_TOTAL_SECONDS:.0f} સેકન્ડથી લાંબું ન ચાલે.")
            self.notes.append({"કિસ્મ": "rest", "અવધિ": dur})
            return None

        if name == "સાફકરો":
            del self.notes[:]
            return None

        if name == "વગાડો":
            return None

        raise DarsheshRuntimeError(line, f"ધ્વનિફલક પર '{name}' નામનું કામ નથી.",
                                   "સૂર, મૌન, સાફકરો કે વગાડો વાપરો.")


def to_wav(notes: list, rate: int = 22050) -> bytes:
    """સૂરોની યાદીમાંથી સાદી WAV ફાઇલ બનાવે (16-bit, mono)."""
    frames = bytearray()
    for n in notes:
        dur = float(n["અવધિ"])
        count = int(rate * dur)
        if n["કિસ્મ"] == "rest":
            frames.extend(b"\x00\x00" * count)
            continue
        hz = float(n["હર્ટ્ઝ"])
        vol = float(n.get("કદ", 0.6))
        fade = min(int(rate * 0.02), max(1, count // 4))     # ક્લિક ન થાય તે માટે
        for i in range(count):
            amp = vol * 0.4
            if i < fade:
                amp *= i / fade
            elif i > count - fade:
                amp *= (count - i) / fade
            value = int(amp * 32767 * math.sin(2 * math.pi * hz * i / rate))
            frames.extend(struct.pack("<h", max(-32768, min(32767, value))))

    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(bytes(frames))
    return buf.getvalue()
