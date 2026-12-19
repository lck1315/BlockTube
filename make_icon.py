"""Teenage Engineering / Braun 감성의 BlockTube macOS 앱 아이콘(.icns) 생성기."""
from __future__ import annotations

import subprocess
import sys
from pathlib import Path

from PySide6.QtCore import QPointF, QRectF, Qt
from PySide6.QtGui import (
    QBrush,
    QColor,
    QGuiApplication,
    QImage,
    QLinearGradient,
    QPainter,
    QPainterPath,
    QPen,
    QPolygonF,
)


def render_icon(size: int) -> QImage:
    img = QImage(size, size, QImage.Format.Format_ARGB32)
    img.fill(Qt.GlobalColor.transparent)

    p = QPainter(img)
    p.setRenderHint(QPainter.RenderHint.Antialiasing, True)

    s = float(size)
    margin = s * 0.08
    rect = QRectF(margin, margin, s - 2 * margin, s - 2 * margin)
    radius = s * 0.22

    # 1. 딥 차콜 스퀘어클 배경 + 은은한 상단 그라데이션
    bg_path = QPainterPath()
    bg_path.addRoundedRect(rect, radius, radius)

    grad = QLinearGradient(0, margin, 0, s - margin)
    grad.setColorAt(0.0, QColor("#242424"))
    grad.setColorAt(1.0, QColor("#121212"))
    p.fillPath(bg_path, QBrush(grad))

    # 2. 정밀한 외곽 테두리
    p.setPen(QPen(QColor("#383838"), max(1.0, s * 0.015)))
    p.drawPath(bg_path)

    # 3. 중앙 시그널 오렌지 2D 플랫 플레이 블록
    inner_w = s * 0.50
    inner_h = s * 0.36
    inner_rect = QRectF((s - inner_w) / 2, (s - inner_h) / 2, inner_w, inner_h)
    inner_path = QPainterPath()
    inner_path.addRoundedRect(inner_rect, s * 0.08, s * 0.08)
    p.fillPath(inner_path, QColor("#FF5A1F"))

    # 4. 깔끔한 화이트 플레이 삼각형
    cx = s * 0.515
    cy = s * 0.50
    tri_r = s * 0.105
    triangle = QPolygonF([
        QPointF(cx - tri_r * 0.72, cy - tri_r * 0.85),
        QPointF(cx - tri_r * 0.72, cy + tri_r * 0.85),
        QPointF(cx + tri_r * 0.95, cy),
    ])
    p.setPen(Qt.PenStyle.NoPen)
    p.setBrush(QColor("#F5F5F5"))
    p.drawPolygon(triangle)

    # 5. 좌상단 Teenage Engineering 스타일 상태 도트
    dot_r = s * 0.032
    p.setBrush(QColor("#30D158"))
    p.drawEllipse(QPointF(margin + s * 0.13, margin + s * 0.13), dot_r, dot_r)

    p.end()
    return img


def main() -> int:
    app = QGuiApplication(sys.argv)
    out_dir = Path(__file__).resolve().parent / "assets"
    iconset = out_dir / "BlockTube.iconset"
    iconset.mkdir(parents=True, exist_ok=True)

    sizes = [16, 32, 128, 256, 512]
    for sz in sizes:
        render_icon(sz).save(str(iconset / f"icon_{sz}x{sz}.png"))
        render_icon(sz * 2).save(str(iconset / f"icon_{sz}x{sz}@2x.png"))

    icns_path = out_dir / "BlockTube.icns"
    subprocess.run(["iconutil", "-c", "icns", str(iconset), "-o", str(icns_path)], check=True)
    print(f"Generated: {icns_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
