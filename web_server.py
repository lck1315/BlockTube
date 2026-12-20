"""BlockTube 무광고 웹 스트림 백엔드 — 안드로이드 방식 순수 스트림 추출 + HTTP Range(206) 미디어 프록시."""
from __future__ import annotations

import json
import socket
import subprocess
import sys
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

# videoId -> (cached_at, {"video_url": ..., "audio_url": ..., "quality": ..., "duration": ...})
_STREAM_CACHE: Dict[str, Tuple[float, dict]] = {}
_CACHE_LOCK = threading.Lock()
_CACHE_TTL_SEC = 1800  # 30분 캐시

_HTTP_SESSION = requests.Session()
_HTTP_SESSION.headers.update({
    "User-Agent": (
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    )
})


def extract_web_playable_stream(video_id: str, max_height: int = 720) -> Optional[dict]:
    """HTML5 <video>/<audio>에서 소리+영상이 광고 없이 바로 재생되는 통합 MP4 + 오디오 전용 스트림 추출."""
    now = time.time()
    with _CACHE_LOCK:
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

    # 1) HTML5 <video>에 완벽 호환되는 통합(muxed) MP4 (H.264 + AAC) 우선
    muxed_mp4 = [
        f
        for f in formats
        if f.get("url")
        and f.get("protocol") in ("https", "http")
        and f.get("ext") == "mp4"
        and f.get("vcodec") not in (None, "none")
        and f.get("acodec") not in (None, "none")
    ]
    within = [f for f in muxed_mp4 if 0 < int(f.get("height") or 0) <= max_height]
    best_muxed = (
        max(within, key=lambda f: (int(f.get("height") or 0), float(f.get("tbr") or 0)))
        if within
        else (max(muxed_mp4, key=lambda f: int(f.get("height") or 0)) if muxed_mp4 else None)
    )

    # 2) 분리 DASH H.264 MP4 비디오 전용 스트림 (720p/1080p — ffmpeg -c copy로 실시간 무손실 합치기!)
    avc_video_only = [
        f
        for f in formats
        if f.get("url")
        and f.get("protocol") in ("https", "http")
        and f.get("ext") == "mp4"
        and str(f.get("vcodec", "")).startswith("avc1")
        and f.get("acodec") in (None, "none")
    ]
    avc_within = [f for f in avc_video_only if 0 < int(f.get("height") or 0) <= max_height]
    best_dash_video = (
        max(avc_within, key=lambda f: (int(f.get("height") or 0), float(f.get("tbr") or 0)))
        if avc_within
        else (min(avc_video_only, key=lambda f: abs(int(f.get("height") or 0) - max_height)) if avc_video_only else None)
    )

    # 3) 오디오 전용 스트림 (m4a / mp4 AAC 우선 — iOS Safari & Chrome 100% 호환)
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

    if not best_muxed and not best_dash_video and not best_audio:
        return None

    chosen_v = best_muxed or best_dash_video
    h = int(chosen_v.get("height") or 0) if chosen_v else 0
    result = {
        "videoId": video_id,
        "video_url": best_muxed["url"] if best_muxed else None,
        "dash_video_url": best_dash_video["url"] if best_dash_video else None,
        "video_mime": "video/mp4",
        "audio_url": best_audio["url"] if best_audio else None,
        "audio_mime": "audio/mp4" if (best_audio and best_audio.get("ext") in ("m4a", "mp4")) else "audio/webm",
        "quality": f"{h}p · H.264" if h else "MP4",
        "duration": int(info.get("duration") or 0),
    }

    with _CACHE_LOCK:
        if len(_STREAM_CACHE) > 200:
            _STREAM_CACHE.clear()
        _STREAM_CACHE[video_id] = (now, result)
    return result


class BlockTubeWebHandler(SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(DOCS_DIR), **kwargs)

    def log_message(self, format: str, *args) -> None:
        # 콘솔 로그 과다 출력 방지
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

    def do_GET(self) -> None:
        parsed = urlparse(self.path)

        if parsed.path == "/api/health":
            self._send_json({"ok": True, "mode": "adfree-proxy"})
            return

        if parsed.path == "/api/stream":
            qs = parse_qs(parsed.query)
            video_id = (qs.get("v") or [""])[0].strip()
            max_h = int((qs.get("h") or ["720"])[0] or "720")
            if len(video_id) != 11:
                self._send_json({"error": "invalid videoId"}, HTTPStatus.BAD_REQUEST)
                return

            info = extract_web_playable_stream(video_id, max_height=max_h)
            if not info:
                self._send_json({"error": "stream unavailable"}, HTTPStatus.BAD_GATEWAY)
                return

            has_direct_video = bool(info.get("video_url"))
            has_remux_video = bool(info.get("dash_video_url") and info.get("audio_url"))
            video_path = (
                f"/api/media?v={video_id}&kind=video"
                if has_direct_video
                else (f"/api/media?v={video_id}&kind=muxed" if has_remux_video else None)
            )
            self._send_json({
                "videoId": video_id,
                "hasVideo": bool(video_path),
                "hasAudio": bool(info.get("audio_url")),
                "qualityLabel": info.get("quality", "H.264"),
                "durationSec": info.get("duration", 0),
                "videoPath": video_path,
                "audioPath": f"/api/media?v={video_id}&kind=audio" if info.get("audio_url") else None,
            })
            return

        if parsed.path == "/api/media":
            qs = parse_qs(parsed.query)
            video_id = (qs.get("v") or [""])[0].strip()
            kind = (qs.get("kind") or ["video"])[0].strip()
            if len(video_id) != 11:
                self.send_error(HTTPStatus.BAD_REQUEST, "Invalid videoId")
                return

            info = extract_web_playable_stream(video_id)
            if not info:
                self.send_error(HTTPStatus.BAD_GATEWAY, "Stream unavailable")
                return

            if kind == "muxed" and info.get("dash_video_url") and info.get("audio_url"):
                self._proxy_remuxed_mp4(info["dash_video_url"], info["audio_url"])
                return

            target_url = info.get("audio_url") if kind == "audio" else info.get("video_url")
            default_mime = info.get("audio_mime", "audio/mp4") if kind == "audio" else info.get("video_mime", "video/mp4")
            if not target_url:
                self.send_error(HTTPStatus.NOT_FOUND, "Requested track unavailable")
                return

            self._proxy_media_stream(target_url, default_mime)
            return

        super().do_GET()

    def _proxy_remuxed_mp4(self, video_url: str, audio_url: str) -> None:
        """분리된 H.264 비디오 + AAC 오디오를 ffmpeg -c copy로 무손실 실시간 합쳐서 MP4 스트리밍."""
        cmd = [
            "/opt/homebrew/bin/ffmpeg",
            "-loglevel", "error",
            "-i", video_url,
            "-i", audio_url,
            "-c", "copy",
            "-movflags", "frag_keyframe+empty_moov+default_base_moof",
            "-f", "mp4",
            "pipe:1",
        ]
        proc = None
        try:
            proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
            self.send_response(HTTPStatus.OK)
            self._add_cors()
            self.send_header("Content-Type", "video/mp4")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Connection", "close")
            self.end_headers()
            assert proc.stdout is not None
            while True:
                chunk = proc.stdout.read(64 * 1024)
                if not chunk:
                    break
                try:
                    self.wfile.write(chunk)
                except (BrokenPipeError, ConnectionResetError):
                    break
        except Exception:
            pass
        finally:
            if proc is not None:
                try:
                    proc.terminate()
                    proc.wait(timeout=2)
                except Exception:
                    try:
                        proc.kill()
                    except Exception:
                        pass

    def _proxy_media_stream(self, upstream_url: str, default_mime: str) -> None:
        req_headers = {}
        range_hdr = self.headers.get("Range")
        if range_hdr:
            req_headers["Range"] = range_hdr

        try:
            with _HTTP_SESSION.get(upstream_url, headers=req_headers, stream=True, timeout=15) as r:
                status = r.status_code
                self.send_response(status)
                self._add_cors()
                self.send_header("Content-Type", r.headers.get("Content-Type", default_mime))
                self.send_header("Accept-Ranges", "bytes")
                if "Content-Length" in r.headers:
                    self.send_header("Content-Length", r.headers["Content-Length"])
                if "Content-Range" in r.headers:
                    self.send_header("Content-Range", r.headers["Content-Range"])
                self.send_header("Cache-Control", "no-store")
                self.end_headers()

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

    def _send_json(self, data: dict, status: HTTPStatus = HTTPStatus.OK) -> None:
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self._add_cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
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
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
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
