"""BlockTube 무광고 웹 스트림 백엔드 — iOS/macOS Safari & Chrome 100% 호환 206 Partial Content MP4/M4A 서빙."""
from __future__ import annotations

import json
import os
import re
import socket
import subprocess
import sys
import tempfile
import threading
import time
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Dict, Optional, Tuple
from urllib.parse import parse_qs, urlparse

import requests
import yt_dlp

DOCS_DIR = Path(__file__).resolve().parent / "docs"
MEDIA_CACHE_DIR = Path(tempfile.gettempdir()) / "blocktube_web_media"
MEDIA_CACHE_DIR.mkdir(parents=True, exist_ok=True)

_STREAM_CACHE: Dict[str, Tuple[float, dict]] = {}
_BUILD_LOCKS: Dict[str, threading.Lock] = {}
_GLOBAL_LOCK = threading.Lock()
_CACHE_TTL_SEC = 1800

_HTTP_SESSION = requests.Session()
_HTTP_SESSION.headers.update({
    "User-Agent": (
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    )
})


def _get_video_lock(key: str) -> threading.Lock:
    with _GLOBAL_LOCK:
        if key not in _BUILD_LOCKS:
            _BUILD_LOCKS[key] = threading.Lock()
        return _BUILD_LOCKS[key]


def _prune_media_cache(max_files: int = 12) -> None:
    try:
        files = sorted(
            [p for p in MEDIA_CACHE_DIR.glob("*.mp4") if p.is_file()],
            key=lambda p: p.stat().st_mtime,
            reverse=True,
        )
        for old in files[max_files:]:
            try:
                old.unlink()
            except Exception:
                pass
    except Exception:
        pass


def extract_web_playable_stream(video_id: str, max_height: int = 720) -> Optional[dict]:
    """YouTube 순수 스트림 추출 (통합 MP4 / 분리 DASH H.264+AAC / 오디오 전용)."""
    now = time.time()
    with _GLOBAL_LOCK:
        cached = _STREAM_CACHE.get(video_id)
        if cached and (now - cached[0]) < _CACHE_TTL_SEC:
            return cached[1]

    url = f"https://www.youtube.com/watch?v={video_id}"
    ydl_opts = {
        "quiet": True,
        "no_warnings": True,
        "skip_download": True,
        "noplaylist": True,
        "extract_flat": False,
    }
    try:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(url, download=False)
    except Exception:
        return None

    if not isinstance(info, dict):
        return None

    formats = info.get("formats") or []

    # 1) 통합 MP4 (있으면 바로 사용)
    muxed_mp4 = [
        f
        for f in formats
        if f.get("url")
        and f.get("protocol") in ("https", "http")
        and f.get("ext") == "mp4"
        and f.get("vcodec") not in (None, "none")
        and f.get("acodec") not in (None, "none")
    ]
    within_m = [f for f in muxed_mp4 if 0 < int(f.get("height") or 0) <= max_height]
    best_muxed = (
        max(within_m, key=lambda f: (int(f.get("height") or 0), float(f.get("tbr") or 0)))
        if within_m
        else (max(muxed_mp4, key=lambda f: int(f.get("height") or 0)) if muxed_mp4 else None)
    )

    # 2) 분리 DASH H.264 MP4 비디오 (480p~720p 우선: 모바일 빠른 로딩 + 선명한 화질)
    avc_video = [
        f
        for f in formats
        if f.get("url")
        and f.get("protocol") in ("https", "http")
        and f.get("ext") == "mp4"
        and str(f.get("vcodec", "")).startswith("avc1")
        and f.get("acodec") in (None, "none")
    ]
    within_v = [f for f in avc_video if 0 < int(f.get("height") or 0) <= max_height]
    best_dash_v = (
        max(within_v, key=lambda f: (int(f.get("height") or 0), float(f.get("tbr") or 0)))
        if within_v
        else (min(avc_video, key=lambda f: abs(int(f.get("height") or 0) - max_height)) if avc_video else None)
    )

    # 3) 오디오 전용 AAC (m4a / mp4)
    audio_only = [
        f
        for f in formats
        if f.get("url")
        and f.get("protocol") in ("https", "http")
        and f.get("vcodec") in (None, "none")
        and f.get("acodec") not in (None, "none")
    ]
    aac_audio = [
        f for f in audio_only if f.get("ext") in ("m4a", "mp4") or "mp4a" in str(f.get("acodec", ""))
    ]
    audio_pool = aac_audio or audio_only
    best_audio = max(audio_pool, key=lambda f: float(f.get("abr") or f.get("tbr") or 0)) if audio_pool else None

    if not best_muxed and not best_dash_v and not best_audio:
        return None

    chosen_v = best_muxed or best_dash_v
    h = int(chosen_v.get("height") or 0) if chosen_v else 0
    result = {
        "videoId": video_id,
        "video_url": best_muxed["url"] if best_muxed else None,
        "dash_video_url": best_dash_v["url"] if best_dash_v else None,
        "audio_url": best_audio["url"] if best_audio else None,
        "audio_mime": "audio/mp4" if (best_audio and best_audio.get("ext") in ("m4a", "mp4")) else "audio/webm",
        "quality": f"{h}p · H.264" if h else "MP4",
        "duration": int(info.get("duration") or 0),
    }

    with _GLOBAL_LOCK:
        if len(_STREAM_CACHE) > 200:
            _STREAM_CACHE.clear()
        _STREAM_CACHE[video_id] = (now, result)
    return result


def ensure_remuxed_mp4_file(video_id: str, video_url: str, audio_url: str) -> Optional[Path]:
    """
    분리 DASH(H.264 + AAC)를 ffmpeg -c copy -movflags +faststart로 정식 MP4 파일로 무손실 합치기.
    정식 파일로 만들어야 iOS Safari의 Range: bytes=0-1 (206 Partial Content) 요청에 100% 응답할 수 있습니다!
    """
    out_path = MEDIA_CACHE_DIR / f"{video_id}.mp4"
    lock = _get_video_lock(video_id)
    with lock:
        if out_path.exists() and out_path.stat().st_size > 10_000:
            out_path.touch()
            return out_path

        tmp_path = MEDIA_CACHE_DIR / f"{video_id}.tmp.mp4"
        try:
            if tmp_path.exists():
                tmp_path.unlink()
        except Exception:
            pass

        cmd = [
            "/opt/homebrew/bin/ffmpeg",
            "-y",
            "-loglevel", "error",
            "-i", video_url,
            "-i", audio_url,
            "-c", "copy",
            "-movflags", "+faststart",
            str(tmp_path),
        ]
        try:
            res = subprocess.run(cmd, timeout=45, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            if res.returncode == 0 and tmp_path.exists() and tmp_path.stat().st_size > 10_000:
                tmp_path.replace(out_path)
                _prune_media_cache()
                return out_path
        except Exception:
            pass
        try:
            if tmp_path.exists():
                tmp_path.unlink()
        except Exception:
            pass
        return None


class BlockTubeWebHandler(SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(DOCS_DIR), **kwargs)

    def log_message(self, format: str, *args) -> None:
        pass

    def _add_cors(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Range, Origin, Accept, Content-Type")
        self.send_header("Access-Control-Expose-Headers", "Content-Length, Content-Range, Accept-Ranges")

    def do_OPTIONS(self) -> None:
        self.send_response(HTTPStatus.NO_CONTENT)
        self._add_cors()
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_HEAD(self) -> None:
        self._handle_request(head_only=True)

    def do_GET(self) -> None:
        self._handle_request(head_only=False)

    def _handle_request(self, head_only: bool) -> None:
        parsed = urlparse(self.path)

        if parsed.path == "/api/health":
            self._send_json({"ok": True, "mode": "adfree-safari-ready"}, head_only=head_only)
            return

        if parsed.path == "/api/stream":
            qs = parse_qs(parsed.query)
            video_id = (qs.get("v") or [""])[0].strip()
            max_h = int((qs.get("h") or ["480"])[0] or "480")
            audio_only = (qs.get("audio") or ["0"])[0] == "1"
            if len(video_id) != 11:
                self._send_json({"error": "invalid videoId"}, HTTPStatus.BAD_REQUEST, head_only=head_only)
                return

            info = extract_web_playable_stream(video_id, max_height=max_h)
            if not info:
                self._send_json({"error": "stream unavailable"}, HTTPStatus.BAD_GATEWAY, head_only=head_only)
                return

            video_path = None
            if not audio_only:
                if info.get("video_url"):
                    video_path = f"/api/media?v={video_id}&kind=video"
                elif info.get("dash_video_url") and info.get("audio_url"):
                    # 미리 정식 MP4 파일로 무손실 리먹싱해 두어 <video>가 즉시 206 Range 재생!
                    mp4_file = ensure_remuxed_mp4_file(video_id, info["dash_video_url"], info["audio_url"])
                    if mp4_file is not None:
                        video_path = f"/api/media?v={video_id}&kind=muxed"

            self._send_json({
                "videoId": video_id,
                "hasVideo": bool(video_path),
                "hasAudio": bool(info.get("audio_url")),
                "qualityLabel": info.get("quality", "H.264"),
                "durationSec": info.get("duration", 0),
                "videoPath": video_path,
                "audioPath": f"/api/media?v={video_id}&kind=audio" if info.get("audio_url") else None,
            }, head_only=head_only)
            return

        if parsed.path == "/api/media":
            qs = parse_qs(parsed.query)
            video_id = (qs.get("v") or [""])[0].strip()
            kind = (qs.get("kind") or ["muxed"])[0].strip()
            if len(video_id) != 11:
                self.send_error(HTTPStatus.BAD_REQUEST, "Invalid videoId")
                return

            if kind == "muxed":
                mp4_path = MEDIA_CACHE_DIR / f"{video_id}.mp4"
                if not mp4_path.exists():
                    info = extract_web_playable_stream(video_id)
                    if info and info.get("dash_video_url") and info.get("audio_url"):
                        ensure_remuxed_mp4_file(video_id, info["dash_video_url"], info["audio_url"])
                if mp4_path.exists():
                    self._serve_local_file_range(mp4_path, "video/mp4", head_only=head_only)
                    return
                self.send_error(HTTPStatus.NOT_FOUND, "Muxed MP4 not ready")
                return

            info = extract_web_playable_stream(video_id)
            if not info:
                self.send_error(HTTPStatus.BAD_GATEWAY, "Stream unavailable")
                return

            target_url = info.get("audio_url") if kind == "audio" else info.get("video_url")
            default_mime = info.get("audio_mime", "audio/mp4") if kind == "audio" else "video/mp4"
            if not target_url:
                self.send_error(HTTPStatus.NOT_FOUND, "Track unavailable")
                return

            self._proxy_remote_range(target_url, default_mime, head_only=head_only)
            return

        if head_only:
            super().do_HEAD()
        else:
            super().do_GET()

    def _serve_local_file_range(self, file_path: Path, mime: str, head_only: bool = False) -> None:
        """iOS/macOS Safari 100% 호환 HTTP 206 Partial Content 로컬 파일 스트리밍."""
        file_size = file_path.stat().st_size
        range_hdr = self.headers.get("Range")
        start = 0
        end = file_size - 1
        status = HTTPStatus.OK

        if range_hdr:
            m = re.match(r"bytes=(\d*)-(\d*)", range_hdr.strip())
            if m:
                s_str, e_str = m.group(1), m.group(2)
                if s_str:
                    start = int(s_str)
                if e_str:
                    end = min(int(e_str), file_size - 1)
                elif not s_str:
                    start = max(0, file_size - int(e_str or 0))
                if start >= file_size or start > end:
                    self.send_response(HTTPStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
                    self._add_cors()
                    self.send_header("Content-Range", f"bytes */{file_size}")
                    self.send_header("Content-Length", "0")
                    self.end_headers()
                    return
                status = HTTPStatus.PARTIAL_CONTENT

        length = end - start + 1
        self.send_response(status)
        self._add_cors()
        self.send_header("Content-Type", mime)
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(length))
        if status == HTTPStatus.PARTIAL_CONTENT:
            self.send_header("Content-Range", f"bytes {start}-{end}/{file_size}")
        self.send_header("Cache-Control", "public, max-age=3600")
        self.end_headers()

        if head_only:
            return

        with open(file_path, "rb") as f:
            f.seek(start)
            remaining = length
            while remaining > 0:
                chunk = f.read(min(128 * 1024, remaining))
                if not chunk:
                    break
                try:
                    self.wfile.write(chunk)
                except (BrokenPipeError, ConnectionResetError):
                    break
                remaining -= len(chunk)

    def _proxy_remote_range(self, upstream_url: str, default_mime: str, head_only: bool = False) -> None:
        req_headers = {}
        range_hdr = self.headers.get("Range")
        if range_hdr:
            req_headers["Range"] = range_hdr

        try:
            method = "HEAD" if head_only else "GET"
            with _HTTP_SESSION.request(method, upstream_url, headers=req_headers, stream=True, timeout=15) as r:
                self.send_response(r.status_code)
                self._add_cors()
                self.send_header("Content-Type", r.headers.get("Content-Type", default_mime))
                self.send_header("Accept-Ranges", "bytes")
                if "Content-Length" in r.headers:
                    self.send_header("Content-Length", r.headers["Content-Length"])
                if "Content-Range" in r.headers:
                    self.send_header("Content-Range", r.headers["Content-Range"])
                self.send_header("Cache-Control", "no-store")
                self.end_headers()

                if head_only:
                    return
                for chunk in r.iter_content(chunk_size=128 * 1024):
                    if not chunk:
                        continue
                    try:
                        self.wfile.write(chunk)
                    except (BrokenPipeError, ConnectionResetError):
                        break
        except Exception:
            try:
                self.send_error(HTTPStatus.BAD_GATEWAY, "Upstream stream error")
            except Exception:
                pass

    def _send_json(self, data: dict, status: HTTPStatus = HTTPStatus.OK, head_only: bool = False) -> None:
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self._add_cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if not head_only:
            self.wfile.write(body)


def _local_ip() -> str:
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"


def main() -> int:
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8787
    server = ThreadingHTTPServer(("0.0.0.0", port), BlockTubeWebHandler)
    ip = _local_ip()
    print(f"🛡 BlockTube 무광고 스트림 서버 실행 중 (Port {port})", flush=True)
    print(f"   - 맥 브라우저:     http://localhost:{port}", flush=True)
    print(f"   - 같은 Wi-Fi 폰:  http://{ip}:{port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n서버를 종료합니다.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
