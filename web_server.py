"""BlockTube 무광고 웹 서버 — 안드로이드 BlockTube와 동일한 순수 스트림 추출(/api/stream) + docs/ 정적 서빙."""
from __future__ import annotations

import json
import socket
import sys
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from blocktube.extractor import YouTubeExtractor
from blocktube.models import AudioLanguageMode

DOCS_DIR = Path(__file__).resolve().parent / "docs"


class BlockTubeWebHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(DOCS_DIR), **kwargs)

    def end_headers(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        super().end_headers()

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        if parsed.path == "/api/health":
            self._send_json({"ok": True, "mode": "adfree-native"})
            return

        if parsed.path == "/api/stream":
            qs = parse_qs(parsed.query)
            video_id = (qs.get("v") or [""])[0].strip()
            audio_only = (qs.get("audio") or ["0"])[0] == "1"
            max_h = int((qs.get("h") or ["720"])[0] or "720")
            if len(video_id) != 11:
                self._send_json({"error": "invalid videoId"}, HTTPStatus.BAD_REQUEST)
                return

            stream = YouTubeExtractor.fetch_playable_stream(
                video_id=video_id,
                max_height_px=max_h,
                audio_language_mode=AudioLanguageMode.ORIGINAL,
                audio_only=audio_only,
            )
            if stream is None:
                self._send_json({"error": "stream unavailable"}, HTTPStatus.BAD_GATEWAY)
                return

            self._send_json({
                "videoId": stream.video_id,
                "videoUrl": stream.video_url,
                "audioUrl": stream.audio_url,
                "hlsUrl": stream.hls_url,
                "isMuxed": stream.is_muxed,
                "qualityLabel": stream.quality_label,
                "durationSec": stream.duration_sec,
            })
            return

        super().do_GET()

    def _send_json(self, data: dict, status: HTTPStatus = HTTPStatus.OK) -> None:
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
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
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
    server = ThreadingHTTPServer(("0.0.0.0", port), BlockTubeWebHandler)
    ip = _local_ip()
    print(f"🛡 BlockTube 무광고 웹 서버 실행 중!")
    print(f"   - 맥 브라우저:     http://localhost:{port}")
    print(f"   - 같은 Wi-Fi 폰:  http://{ip}:{port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n서버를 종료합니다.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
