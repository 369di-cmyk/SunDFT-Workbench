"""Draw a small lattice emblem from geometry, without font or image dependencies."""

import math
import struct
import zlib


def png(size):
    points = [
        (0.25, 0.39),
        (0.55, 0.24),
        (0.76, 0.41),
        (0.47, 0.57),
        (0.25, 0.64),
        (0.47, 0.80),
        (0.76, 0.64),
    ]
    edges = [(0, 1), (1, 2), (2, 3), (3, 0), (0, 4), (4, 5), (5, 3), (5, 6), (6, 2)]

    def segment(x, y, a, b):
        dx = b[0] - a[0]
        dy = b[1] - a[1]
        t = max(0, min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy)))
        return math.hypot(x - a[0] - t * dx, y - a[1] - t * dy)

    def mix(a, b, t):
        t = min(1, max(0, t))
        return tuple(round(x + (y - x) * t) for x, y in zip(a, b))

    data = bytearray()
    for yy in range(size):
        data.append(0)
        for xx in range(size):
            x = (xx + 0.5) / size
            y = (yy + 0.5) / size
            corner = (
                math.hypot(max(abs(x - 0.5) - 0.29, 0), max(abs(y - 0.5) - 0.29, 0))
                - 0.17
            )
            alpha = round(255 * min(1, max(0, 0.5 - corner * size)))
            c = mix((39, 91, 86), (23, 48, 54), y)
            near = min(segment(x, y, points[i], points[j]) for i, j in edges)
            c = mix(c, (147, 194, 179), (0.012 - near) * size + 0.5)
            for i, (a, b) in enumerate(points):
                r = 0.042 if i in (1, 3, 4) else 0.031
                c = mix(
                    c,
                    (232, 158, 123) if i in (1, 3, 4) else (205, 231, 213),
                    (r - math.hypot(x - a, y - b)) * size + 0.5,
                )
            data.extend((*c, alpha))

    def chunk(tag, body):
        return (
            struct.pack(">I", len(body))
            + tag
            + body
            + struct.pack(">I", zlib.crc32(tag + body))
        )

    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(data, 9))
        + chunk(b"IEND", b"")
    )


def mac_icon(dest):
    sections = []
    for size, tag in ((32, b"ic11"), (64, b"ic12"), (128, b"ic07"), (256, b"ic08")):
        data = png(size)
        sections.append(tag + struct.pack(">I", len(data) + 8) + data)
    body = b"".join(sections)
    dest.write_bytes(b"icns" + struct.pack(">I", len(body) + 8) + body)
