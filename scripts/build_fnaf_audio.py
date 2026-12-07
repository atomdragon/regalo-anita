#!/usr/bin/env python3
"""
Extrae el golpe corto de jumpscare (< 1.2 s) desde el video de referencia
y genera la pista ambiental de tension en formato .mp3 normalizado (-1.5 a -1.0 dBTP)
sin cargar el video pesado en el navegador.

Uso:
  ./.venv/bin/python scripts/build_fnaf_audio.py
"""

from pathlib import Path
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parent.parent
SRC_VIDEO = ROOT / "video" / "FNAF In Real Time - All Jumpscares.mp4"
OUT_DIR = ROOT / "music"
OUT_JUMPSCARE = OUT_DIR / "fnaf-jumpscare.mp3"
OUT_TENSION = OUT_DIR / "fnaf-tension.mp3"


def run_ffmpeg(args: list[str]) -> subprocess.CompletedProcess:
    proc = subprocess.run(
        ["ffmpeg", "-y", *args],
        capture_output=True,
        text=True,
        check=False,
    )
    if proc.returncode != 0:
        raise RuntimeError(f"ffmpeg fallo:\n{proc.stderr}")
    return proc


def build_jumpscare_mp3() -> None:
    if not SRC_VIDEO.exists():
        raise FileNotFoundError(f"No se encontro el video fuente: {SRC_VIDEO}")

    # Segmento 75.82 s .. 76.87 s (1.05 s < 1.2 s) con paso alto anti-retumbo,
    # fade-in/out limpio y limitador suave para picos entre -1.5 y -1.0 dBTP.
    af_chain = (
        "highpass=f=45,"
        "lowpass=f=13500,"
        "afade=t=in:st=0:d=0.015,"
        "afade=t=out:st=0.82:d=0.23,"
        "loudnorm=I=-11:TP=-1.5:LRA=6,"
        "alimiter=limit=0.841:attack=3:release=40"
    )
    run_ffmpeg([
        "-ss", "75.82",
        "-t", "1.05",
        "-i", str(SRC_VIDEO),
        "-vn",
        "-af", af_chain,
        "-ar", "44100",
        "-ac", "2",
        "-c:a", "libmp3lame",
        "-b:a", "160k",
        str(OUT_JUMPSCARE),
    ])


def build_tension_mp3() -> None:
    # Bucle oscuro estilo FNAF de 9.6 s: zumbido grave + estatica tenue filtrada,
    # sin fatiga auditiva y con cruce limpio en los extremos para loop continuo.
    filter_complex = (
        "sine=f=46:sample_rate=44100:duration=9.6[sub];"
        "sine=f=69:sample_rate=44100:duration=9.6[fifth];"
        "anoisesrc=color=pink:sample_rate=44100:duration=9.6[noise];"
        "[sub]volume=0.32[s1];"
        "[fifth]volume=0.14[s2];"
        "[noise]bandpass=f=420:width_type=h:w=520,volume=0.22[n1];"
        "[s1][s2][n1]amix=inputs=3:normalize=0,"
        "lowpass=f=1450,"
        "tremolo=f=0.42:d=0.28,"
        "afade=t=in:st=0:d=0.25,"
        "afade=t=out:st=9.35:d=0.25,"
        "loudnorm=I=-18:TP=-1.8:LRA=4,"
        "alimiter=limit=0.81:attack=5:release=60[out]"
    )
    run_ffmpeg([
        "-f", "lavfi",
        "-i", "anullsrc=r=44100:cl=stereo",
        "-filter_complex", filter_complex,
        "-map", "[out]",
        "-t", "9.6",
        "-ar", "44100",
        "-ac", "2",
        "-c:a", "libmp3lame",
        "-b:a", "128k",
        str(OUT_TENSION),
    ])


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
    build_jumpscare_mp3()
    build_tension_mp3()
    for p in (OUT_JUMPSCARE, OUT_TENSION):
        integ, peak = measure_ebur128(p)
        print(f"{p.name}: {p.stat().st_size} bytes | {integ} | {peak}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
