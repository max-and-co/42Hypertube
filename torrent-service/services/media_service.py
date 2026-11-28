import asyncio
from pathlib import Path

from fastapi.responses import Response, StreamingResponse

from runtime_state import LiveOutput, TorrentFile
from services.common import guess_media_type, parse_range_header


async def build_streaming_response(src: TorrentFile, range_header: str | None) -> Response:
    """Byte-range answer for a file that may still be downloading.

    Sizes come from the torrent, not from the file on disk, and every chunk
    waits for its pieces (session_service.iter_source) - so a player never
    receives bytes that have not been downloaded yet.
    """
    from services.session_service import iter_source, plays_front_to_back  # avoid an import cycle

    file_size = src.size
    media_type = guess_media_type(src.path)

    if await plays_front_to_back(src):
        # No Accept-Ranges and the Range header ignored (HTTP allows it): the
        # browser reads it in order, as the download arrives.
        headers = {"Cache-Control": "no-store", "Content-Length": str(file_size)}
        return StreamingResponse(iter_source(src, 0, file_size - 1), status_code=200, media_type=media_type, headers=headers)

    headers = {"Accept-Ranges": "bytes", "Cache-Control": "no-store"}

    if range_header and range_header.startswith("bytes="):
        parsed = parse_range_header(range_header, file_size)
        if parsed is None:
            return Response(status_code=416, headers={"Content-Range": f"bytes */{file_size}"})
        start, end = parsed
        headers.update({"Content-Range": f"bytes {start}-{end}/{file_size}", "Content-Length": str(end - start + 1)})
        return StreamingResponse(iter_source(src, start, end), status_code=206, media_type=media_type, headers=headers)

    headers["Content-Length"] = str(file_size)
    return StreamingResponse(iter_source(src, 0, file_size - 1), status_code=200, media_type=media_type, headers=headers)


def build_live_response(out: LiveOutput) -> StreamingResponse:
    """A conversion in progress has no final size yet: send it as it grows.
    No Accept-Ranges, so the browser plays it front to back."""
    from services.session_service import iter_live

    return StreamingResponse(iter_live(out), status_code=200, media_type="video/mp4", headers={"Cache-Control": "no-store"})


def _playable_prefix(path: Path, available: int) -> int:
    """Length of the start of an mp4 that a player can open on its own: up to
    the end of its last complete top-level box, never ending on a moof whose
    media has not arrived. 0 while the moov (the index) is not complete."""
    end = good = 0
    seen_moov = False
    with path.open("rb") as handle:
        while end + 8 <= available:
            handle.seek(end)
            head = handle.read(16)
            if len(head) < 8:
                break
            size = int.from_bytes(head[:4], "big")
            kind = head[4:8]
            if size == 1:
                if len(head) < 16:
                    break
                size = int.from_bytes(head[8:16], "big")
            elif size == 0:  # the box runs to the end of the file
                size = available - end
            if size < 8 or end + size > available:
                break
            end += size
            seen_moov = seen_moov or kind == b"moov"
            if kind != b"moof":
                good = end
    return good if seen_moov else 0


async def _iter_file(path: Path, start: int, end: int):
    from services.session_service import READ_CHUNK, _read

    position = start
    while position <= end:
        data = await asyncio.to_thread(_read, path, position, min(READ_CHUNK, end - position + 1))
        if not data:
            return
        yield data
        position += len(data)


async def build_seekable_snapshot(path: Path, available: int, range_header: str | None, media_type: str) -> Response:
    """The part of a fragmented mp4 that has arrived, as an ordinary seekable
    file: what is sent front to back cannot be seeked (Chrome snaps every seek
    to 0:00), so the player reopens this when the viewer jumps. Every byte is
    already on disk, and it is cut on a fragment boundary so it plays to its end."""
    size = await asyncio.to_thread(_playable_prefix, path, available) if available > 0 else 0
    if size <= 0:
        return Response(status_code=409, headers={"Retry-After": "2", "Cache-Control": "no-store"})
    headers = {"Accept-Ranges": "bytes", "Cache-Control": "no-store"}
    start, end = 0, size - 1
    status = 200
    if range_header and range_header.startswith("bytes="):
        parsed = parse_range_header(range_header, size)
        if parsed is None:
            return Response(status_code=416, headers={"Content-Range": f"bytes */{size}"})
        start, end = parsed
        status = 206
        headers["Content-Range"] = f"bytes {start}-{end}/{size}"
    headers["Content-Length"] = str(end - start + 1)
    return StreamingResponse(_iter_file(path, start, end), status_code=status, media_type=media_type, headers=headers)


def subtitle_media_type(path: Path) -> str:
    return "text/vtt"
