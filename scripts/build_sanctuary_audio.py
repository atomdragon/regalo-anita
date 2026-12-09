#!/usr/bin/env python3
"""
Genera pistas musicales tranquilas, calidas y melodiosas en formato .mp3
(normalizadas entre -1.5 y -1.0 dBTP) para la Cueva de Zafiros y los rincones
musicales del Jardin Zen, sin dependencias externas de red.

Uso:
  ./.venv/bin/python scripts/build_sanctuary_audio.py
"""

from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import wave
import numpy as np
from scipy import signal

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "music"
SR = 44100

NOTE_HZ = {
    "C2": 65.41, "D2": 73.42, "E2": 82.41, "F2": 87.31, "G2": 98.00, "A2": 110.00, "B2": 123.47,
    "C3": 130.81, "D3": 146.83, "E3": 164.81, "F3": 174.61, "G3": 196.00, "A3": 220.00, "B3": 246.94,
    "C4": 261.63, "D4": 293.66, "E4": 329.63, "F4": 349.23, "Fs4": 369.99, "G4": 392.00, "A4": 440.00, "B4": 493.88,
    "C5": 523.25, "D5": 587.33, "E5": 659.25, "F5": 698.46, "Fs5": 739.99, "G5": 783.99, "A5": 880.00, "B5": 987.77,
    "C6": 1046.50, "D6": 1174.66, "E6": 1318.51, "G6": 1567.98,
}


def add_note_stereo(buf: np.ndarray, start_s: float, freq: float, dur_s: float,
                    amp: float, pan: float = 0.0, voice: str = "harp") -> None:
    """Sintetiza una nota calida con envolvente suave y la suma con wrap circular para bucle limpio."""
    total = buf.shape[0]
    n_len = max(64, int((dur_s + 0.35) * SR))
    t = np.arange(n_len, dtype=np.float64) / SR

    if voice == "pad":
        att = min(1.1, dur_s * 0.35)
        rel = min(1.4, dur_s * 0.45)
        env = np.minimum(t / max(0.02, att), 1.0)
        tail_mask = t > max(0.05, dur_s - rel)
        env[tail_mask] *= np.maximum(0.0, 1.0 - (t[tail_mask] - (dur_s - rel)) / max(0.05, rel))
        env *= np.exp(-np.maximum(0.0, t - dur_s) * 4.0)
        wave_l = (
            0.72 * np.sin(2 * np.pi * freq * t)
            + 0.20 * np.sin(2 * np.pi * (freq * 2.002) * t + 0.4)
            + 0.08 * np.sin(2 * np.pi * (freq * 3.0) * t)
        )
        wave_r = (
            0.72 * np.sin(2 * np.pi * (freq * 0.9985) * t + 0.3)
            + 0.20 * np.sin(2 * np.pi * (freq * 2.0) * t)
            + 0.08 * np.sin(2 * np.pi * (freq * 3.003) * t + 0.6)
        )
        mono = None
    elif voice == "bell":
        env = (1.0 - np.exp(-t / 0.014)) * np.exp(-t / max(0.25, dur_s * 0.65))
        mono = (
            0.78 * np.sin(2 * np.pi * freq * t)
            + 0.16 * np.sin(2 * np.pi * (freq * 2.0) * t) * np.exp(-t * 2.4)
            + 0.06 * np.sin(2 * np.pi * (freq * 3.0) * t) * np.exp(-t * 5.0)
        )
    elif voice == "epiano":
        env = (1.0 - np.exp(-t / 0.012)) * np.exp(-t / max(0.3, dur_s * 0.72))
        tine = np.sin(2 * np.pi * (freq * 4.0) * t) * np.exp(-t * 14.0) * 0.12
        mono = (
            0.78 * np.sin(2 * np.pi * freq * t)
            + 0.22 * np.sin(2 * np.pi * (freq * 2.0) * t) * np.exp(-t * 2.1)
            + tine
        )
    else:  # harp / felt piano
        env = (1.0 - np.exp(-t / 0.018)) * np.exp(-t / max(0.32, dur_s * 0.68))
        mono = (
            0.74 * np.sin(2 * np.pi * freq * t)
            + 0.20 * np.sin(2 * np.pi * (freq * 2.0) * t) * np.exp(-t * 2.8)
            + 0.06 * np.sin(2 * np.pi * (freq * 3.0) * t) * np.exp(-t * 5.2)
        )

    fade_out = np.ones_like(t)
    tail_idx = max(1, int(0.18 * SR))
    fade_out[-tail_idx:] = np.linspace(1.0, 0.0, tail_idx)

    ang = (pan + 1.0) * (np.pi / 4.0)
    gl = np.cos(ang) * amp
    gr = np.sin(ang) * amp

    start_idx = int(start_s * SR) % total
    indices = (start_idx + np.arange(n_len)) % total
    if mono is not None:
        s_l = mono * env * fade_out * gl
        s_r = mono * env * fade_out * gr
    else:
        s_l = wave_l * env * fade_out * gl
        s_r = wave_r * env * fade_out * gr
    np.add.at(buf[:, 0], indices, s_l)
    np.add.at(buf[:, 1], indices, s_r)


def add_plucked_guitar(buf: np.ndarray, start_s: float, freq: float, dur_s: float,
                       amp: float, pan: float = 0.0) -> None:
    """Sintesis Karplus-Strong calida tipo guitarra acustica de nylon."""
    total = buf.shape[0]
    n_len = max(128, int(dur_s * SR))
    period = max(4, int(round(SR / freq)))
    rng = np.random.default_rng(int(freq * 100 + start_s * 1000) & 0xFFFFFFFF)

    exc = rng.uniform(-1.0, 1.0, period)
    # Suavizado inicial para tono calido de cuerda de nylon
    for _ in range(2):
        exc = 0.5 * exc + 0.25 * np.roll(exc, 1) + 0.25 * np.roll(exc, -1)

    y = np.zeros(n_len, dtype=np.float64)
    y[:period] = exc
    decay = 0.9945
    for i in range(period, n_len):
        y[i] = decay * 0.5 * (y[i - period] + y[i - period + 1])

    fade = np.ones(n_len, dtype=np.float64)
    f_len = min(n_len, int(0.15 * SR))
    fade[-f_len:] = np.linspace(1.0, 0.0, f_len)
    att_len = min(n_len, int(0.008 * SR))
    fade[:att_len] = np.linspace(0.0, 1.0, att_len)
    y *= fade

    ang = (pan + 1.0) * (np.pi / 4.0)
    idx = (int(start_s * SR) + np.arange(n_len)) % total
    np.add.at(buf[:, 0], idx, y * amp * np.cos(ang))
    np.add.at(buf[:, 1], idx, y * amp * np.sin(ang))


def apply_lush_reverb(buf: np.ndarray, wet: float = 0.30) -> np.ndarray:
    """Reverb algoritmico multi-tap circular (sin cortes en bucle) + filtro paso bajo calido."""
    reverb = np.zeros_like(buf)
    taps = [
        (0.073, 0.34, -0.45),
        (0.127, 0.27, 0.42),
        (0.211, 0.22, -0.25),
        (0.317, 0.17, 0.30),
        (0.461, 0.12, -0.15),
        (0.643, 0.08, 0.18),
    ]
    for delay_s, gain, cross in taps:
        shift = int(delay_s * SR)
        rolled = np.roll(buf, shift, axis=0)
        if cross < 0:
            reverb[:, 0] += rolled[:, 0] * gain
            reverb[:, 1] += (rolled[:, 1] * 0.7 + rolled[:, 0] * 0.3) * gain
        else:
            reverb[:, 0] += (rolled[:, 0] * 0.7 + rolled[:, 1] * 0.3) * gain
            reverb[:, 1] += rolled[:, 1] * gain

    sos = signal.butter(2, 2600.0, btype="low", fs=SR, output="sos")
    reverb = signal.sosfiltfilt(sos, reverb, axis=0)
    return buf * (1.0 - wet * 0.35) + reverb * wet


def render_cave_track() -> np.ndarray:
    """32 s en bucle limpio: arpa celeste, piano fieltro, campanas cristalinas y pad F Lydian."""
    dur_s = 32.0
    buf = np.zeros((int(dur_s * SR), 2), dtype=np.float64)

    chords = [
        (["F2", "C3", "G3", "A3", "E4"], ["A4", "C5", "E5", "G5", "E5", "C5", "D5", "A4"]),
        (["F2", "D3", "G3", "B3", "E4"], ["B4", "D5", "E5", "G5", "Fs5", "E5", "D5", "B4"]),
        (["E2", "B2", "G3", "D4", "Fs4"], ["G4", "B4", "D5", "Fs5", "E5", "D5", "B4", "A4"]),
        (["A2", "E3", "B3", "C4", "G4"], ["E5", "C5", "B4", "A4", "G4", "A4", "B4", "E5"]),
        (["D2", "A2", "E3", "F3", "C4"], ["F4", "A4", "C5", "E5", "D5", "C5", "A4", "G4"]),
        (["G2", "D3", "A3", "C4", "F4"], ["A4", "C5", "D5", "F5", "E5", "D5", "C5", "A4"]),
        (["C2", "G2", "D3", "E3", "B3"], ["G4", "B4", "D5", "E5", "G5", "E5", "D5", "B4"]),
        (["B2", "G3", "A3", "D4", "E4"], ["D5", "E5", "G5", "A5", "G5", "E5", "D5", "C5"]),
    ]
    melody_bars = [
        [(0.0, "E5", 1.8), (1.5, "G5", 1.4), (2.5, "A5", 1.8)],
        [(0.0, "G5", 1.5), (1.5, "E5", 1.2), (2.5, "D5", 1.9)],
        [(0.0, "B4", 1.4), (1.0, "D5", 1.2), (2.0, "Fs5", 2.0)],
        [(0.0, "E5", 2.2), (2.5, "C5", 1.6)],
        [(0.0, "A4", 1.4), (1.0, "C5", 1.2), (2.0, "E5", 1.8)],
        [(0.0, "D5", 1.5), (1.5, "C5", 1.2), (2.5, "A4", 1.8)],
        [(0.0, "B4", 1.6), (1.5, "D5", 1.2), (2.5, "E5", 2.0)],
        [(0.0, "G5", 1.8), (2.0, "E5", 1.2), (3.0, "D5", 1.5)],
    ]
    sparkles = [(0.5, "C6"), (2.0, "G6"), (6.5, "E6"), (10.0, "D6"), (14.5, "G6"), (18.5, "E6"), (24.5, "C6"), (29.5, "G6")]

    for bar_idx, (pad_notes, arp_notes) in enumerate(chords):
        bar_t = bar_idx * 4.0
        for i, n in enumerate(pad_notes):
            add_note_stereo(
                buf, bar_t, NOTE_HZ[n], 4.2,
                amp=0.11 if i == 0 else 0.055,
                pan=(i - 2) * 0.14,
                voice="pad",
            )
        for step_idx, n in enumerate(arp_notes):
            add_note_stereo(
                buf, bar_t + step_idx * 0.5, NOTE_HZ[n], 1.75,
                amp=0.078,
                pan=-0.32 + (step_idx % 4) * 0.21,
                voice="harp",
            )
        for offset, n, mdur in melody_bars[bar_idx]:
            add_note_stereo(
                buf, bar_t + offset, NOTE_HZ[n], mdur + 0.5,
                amp=0.115,
                pan=0.08,
                voice="epiano",
            )

    for sp_t, n in sparkles:
        add_note_stereo(buf, sp_t, NOTE_HZ[n], 1.9, amp=0.036, pan=np.sin(sp_t) * 0.45, voice="bell")

    return apply_lush_reverb(buf, wet=0.34)


def render_morat_motif() -> np.ndarray:
    """16 s en bucle calido estilo guitarra acustica pop-folk + piano suave."""
    dur_s = 16.0
    buf = np.zeros((int(dur_s * SR), 2), dtype=np.float64)
    prog = [
        (["C3", "G3", "C4", "E4", "G4"], "C2", [("E5", 0.0), ("G5", 0.75), ("E5", 1.5), ("D5", 2.5)]),
        (["G3", "D4", "G4", "B4", "D5"], "G2", [("D5", 0.0), ("B4", 1.0), ("G4", 2.0), ("A4", 3.0)]),
        (["A3", "E4", "A4", "C5", "E5"], "A2", [("C5", 0.0), ("E5", 0.75), ("C5", 1.75), ("B4", 2.75)]),
        (["F3", "C4", "F4", "A4", "C5"], "F2", [("A4", 0.0), ("C5", 1.0), ("D5", 2.0), ("C5", 3.0)]),
    ]
    for bar_idx, (strings, bass, mel) in enumerate(prog):
        bt = bar_idx * 4.0
        add_note_stereo(buf, bt, NOTE_HZ[bass], 3.8, amp=0.12, pan=0.0, voice="pad")
        pattern = [0.0, 0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 3.5]
        str_order = [0, 1, 2, 3, 4, 3, 2, 1]
        for p_t, s_i in zip(pattern, str_order):
            add_plucked_guitar(
                buf, bt + p_t, NOTE_HZ[strings[s_i]], 1.45,
                amp=0.13, pan=-0.2 + s_i * 0.1
            )
        for mn, mt in mel:
            add_note_stereo(buf, bt + mt, NOTE_HZ[mn], 1.35, amp=0.085, pan=0.16, voice="harp")

    return apply_lush_reverb(buf, wet=0.26)


def render_kpop_motif() -> np.ndarray:
    """16 s en bucle synth-pop luminoso en tonos pastel con campanas suaves."""
    dur_s = 16.0
    buf = np.zeros((int(dur_s * SR), 2), dtype=np.float64)
    prog = [
        (["F3", "A3", "C4", "E4"], "F2", ["F4", "A4", "C5", "E5", "C5", "A4", "E5", "G5"]),
        (["G3", "B3", "D4", "G4"], "G2", ["G4", "B4", "D5", "G5", "D5", "B4", "F5", "E5"]),
        (["E3", "G3", "B3", "D4"], "E2", ["E4", "G4", "B4", "D5", "B4", "G4", "D5", "E5"]),
        (["A3", "C4", "E4", "G4"], "A2", ["A4", "C5", "E5", "G5", "E5", "C5", "B4", "G4"]),
    ]
    for bar_idx, (ch, bass, arp) in enumerate(prog):
        bt = bar_idx * 4.0
        for p in (0.0, 1.5, 2.5):
            add_note_stereo(buf, bt + p, NOTE_HZ[bass], 1.1, amp=0.13, pan=0.0, voice="pad")
        for off in (0.0, 2.0):
            for idx, cn in enumerate(ch):
                add_note_stereo(buf, bt + off, NOTE_HZ[cn], 1.7, amp=0.065, pan=(idx - 1.5) * 0.2, voice="epiano")
        for i, an in enumerate(arp):
            add_note_stereo(
                buf, bt + i * 0.5, NOTE_HZ[an], 0.95,
                amp=0.082, pan=np.sin(i * 0.9) * 0.35, voice="bell"
            )

    return apply_lush_reverb(buf, wet=0.28)


def encode_mp3(stereo: np.ndarray, out_path: Path, loudness_i: float = -16.0) -> None:
    peak = float(np.max(np.abs(stereo)))
    if peak > 1e-6:
        stereo = stereo / peak * 0.85
    pcm = np.clip(stereo * 32767.0, -32767, 32767).astype("<i2")

    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
        wav_path = Path(tmp.name)
    try:
        with wave.open(str(wav_path), "wb") as wf:
            wf.setnchannels(2)
            wf.setsampwidth(2)
            wf.setframerate(SR)
            wf.writeframes(pcm.tobytes())

        af = (
            f"highpass=f=32,"
            f"loudnorm=I={loudness_i}:TP=-1.5:LRA=5,"
            f"alimiter=limit=0.841:attack=4:release=50"
        )
        proc = subprocess.run(
            [
                "ffmpeg", "-y", "-i", str(wav_path),
                "-af", af,
                "-ar", "44100", "-ac", "2",
                "-c:a", "libmp3lame", "-b:a", "128k",
                str(out_path),
            ],
            capture_output=True,
            text=True,
            check=False,
        )
        if proc.returncode != 0:
            raise RuntimeError(f"ffmpeg fallo en {out_path.name}:\n{proc.stderr}")
    finally:
        wav_path.unlink(missing_ok=True)


def measure_ebur128(path: Path) -> tuple[str, str]:
    proc = subprocess.run(
        ["ffmpeg", "-i", str(path), "-af", "ebur128=peak=true", "-f", "null", "-"],
        capture_output=True,
        text=True,
        check=True,
    )
    integrated = ""
    peak = ""
    for line in proc.stderr.splitlines():
        if "I:" in line and "LUFS" in line:
            integrated = line.strip()
        elif "Peak:" in line and "dBFS" in line:
            peak = line.strip()
    return integrated, peak


def main() -> int:
    if shutil.which("ffmpeg") is None:
        print("Error: ffmpeg no esta disponible en PATH.", file=sys.stderr)
        return 1
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    tracks = [
        (OUT_DIR / "cueva-zafiros.mp3", render_cave_track(), -16.0),
        (OUT_DIR / "morat-motif.mp3", render_morat_motif(), -16.5),
        (OUT_DIR / "kpop-motif.mp3", render_kpop_motif(), -16.5),
    ]
    for path, audio_arr, target_i in tracks:
        encode_mp3(audio_arr, path, loudness_i=target_i)
        integ, peak = measure_ebur128(path)
        print(f"{path.name}: {path.stat().st_size} bytes | {integ} | {peak}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
