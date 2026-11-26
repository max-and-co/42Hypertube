"""Build-time: generate the fixture videos (ffmpeg test patterns, no third
party content) and one .torrent per fixture film.

Layout (mirrors archive.org): /fixtures/items/<id>/<files>, torrent root
folder = <id>, torrent file served as /download/<id>/<id>_archive.torrent.
"""
import shutil
import subprocess
from pathlib import Path

import libtorrent as lt

from catalog import FIXTURE_ITEMS

ROOT = Path("/fixtures")
ITEMS = ROOT / "items"
TORRENTS = ROOT / "torrents"
TRACKER = "http://tracker/announce"
PIECE = 64 * 1024

SRT = {
    "en": ["Hello from the signal reel.", "This line is in English.", "End of the test pattern."],
    "fr": ["Bonjour depuis la bobine.", "Cette ligne est en français.", "Fin de la mire."],
    "es": ["Hola desde la bobina.", "Esta línea está en español.", "Fin de la carta de ajuste."],
}


def ffmpeg(*args: str) -> None:
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *args], check=True)


def srt(lang: str) -> str:
    cues = []
    for n, line in enumerate(SRT[lang]):
        cues.append(f"{n + 1}\n00:00:{n * 10 + 1:02d},000 --> 00:00:{n * 10 + 8:02d},000\n{line}\n")
    return "\n".join(cues)


def main() -> None:
    base = ROOT / "base"
    base.mkdir(parents=True, exist_ok=True)
    webm, mkv = base / "pattern.webm", base / "pattern.mkv"
    # VP9 + Opus: plays in Chromium and Firefox builds without proprietary codecs.
    ffmpeg("-f", "lavfi", "-i", "testsrc2=size=640x360:rate=24", "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000",
           "-t", "40", "-c:v", "libvpx-vp9", "-b:v", "1200k", "-deadline", "realtime", "-cpu-used", "8", "-g", "48",
           "-c:a", "libopus", "-b:a", "64k", "-cues_to_front", "1", str(webm))
    # H.264 + MP3 in Matroska: not natively playable, the app must convert it.
    ffmpeg("-f", "lavfi", "-i", "testsrc=size=640x360:rate=24", "-f", "lavfi", "-i", "sine=frequency=660:sample_rate=44100",
           "-t", "30", "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-b:v", "1200k", "-g", "24",
           "-c:a", "libmp3lame", "-b:a", "96k", str(mkv))

    TORRENTS.mkdir(parents=True, exist_ok=True)
    for ident, spec in FIXTURE_ITEMS.items():
        folder = ITEMS / ident
        folder.mkdir(parents=True, exist_ok=True)
        if spec["kind"] == "webm":
            shutil.copy(webm, folder / f"{ident}.webm")
            for lang in ("en", "fr", "es"):
                (folder / f"{ident}.{lang}.srt").write_text(srt(lang), encoding="utf-8")
        else:
            shutil.copy(mkv, folder / f"{ident}.mkv")
        fs = lt.file_storage()
        lt.add_files(fs, str(folder))
        # v1 only, like archive.org's torrents (files packed back to back).
        t = lt.create_torrent(fs, PIECE, flags=lt.create_torrent.v1_only)
        t.add_tracker(TRACKER)
        t.set_creator("hypertube-qa")
        lt.set_piece_hashes(t, str(ITEMS))
        (TORRENTS / f"{ident}_archive.torrent").write_bytes(lt.bencode(t.generate()))
        print("fixture", ident, [p.name for p in folder.iterdir()])


if __name__ == "__main__":
    main()
