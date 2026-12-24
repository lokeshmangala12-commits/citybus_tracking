"""
NexaBus Live Interactive Simulation Server (Zero-Dependency Python 3)
Simulates Bengaluru BMTC buses moving in real time and serves the full
Web Portal (/), Digital Pass & QR, Ticketing, Driver, Scanner, and Admin (/admin/).
"""

from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs, unquote
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import json
import math
import mimetypes
import os
import pathlib
import secrets
import threading
import time

ROOT_DIR = pathlib.Path(__file__).resolve().parent
WEB_DIR = ROOT_DIR / "web"
ADMIN_DIR = ROOT_DIR / "admin"
PORT = int(os.environ.get("PORT", "8080"))
QR_SECRET = b"nexabus-sim-qr-hmac-secret"

# =============================================================================
# Pure-Python ISO/IEC 18004 QR Code SVG Generator (Versions 1-8, ECC L)
# =============================================================================
GF_EXP = [0] * 512
GF_LOG = [0] * 256
_x = 1
for _i in range(255):
    GF_EXP[_i] = _x
    GF_LOG[_x] = _i
    _x <<= 1
    if _x & 0x100:
        _x ^= 0x11D
for _i in range(255, 512):
    GF_EXP[_i] = GF_EXP[_i - 255]

def _gf_mul(a, b):
    return 0 if (a == 0 or b == 0) else GF_EXP[GF_LOG[a] + GF_LOG[b]]

def _rs_gen(ec_len):
    poly = [1]
    for i in range(ec_len):
        nxt = [0] * (len(poly) + 1)
        f = GF_EXP[i]
        for j, c in enumerate(poly):
            nxt[j] ^= c
            nxt[j + 1] ^= _gf_mul(c, f)
        poly = nxt
    return poly

def _rs_ecc(data, ec_len):
    gen = _rs_gen(ec_len)
    res = list(data) + [0] * ec_len
    for i in range(len(data)):
        coef = res[i]
        if coef != 0:
            for j, g in enumerate(gen):
                res[i + j] ^= _gf_mul(g, coef)
    return res[len(data):]

QR_SPECS = [
    (1, 19, 7, 1, 19, []),
    (2, 34, 10, 1, 34, [6, 18]),
    (3, 55, 15, 1, 55, [6, 22]),
    (4, 80, 20, 1, 80, [6, 26]),
    (5, 108, 26, 1, 108, [6, 30]),
    (6, 136, 18, 2, 68, [6, 34]),
    (7, 156, 20, 2, 78, [6, 22, 38]),
    (8, 194, 24, 2, 97, [6, 24, 42]),
]

def generate_qr_svg(text: str, size_px: int = 220) -> str:
    raw = text.encode("utf-8")
    spec = next((s for s in QR_SPECS if s[1] >= len(raw) + 2), None)
    if spec is None:
        return f'<svg xmlns="http://www.w3.org/2000/svg" width="{size_px}" height="{size_px}"><rect width="100%" height="100%" fill="#fff"/></svg>'
    ver, data_bytes, ec_per_blk, g1_blks, g1_data, align = spec
    bits = []
    def push(val, n):
        for i in range(n - 1, -1, -1):
            bits.append((val >> i) & 1)
    push(0b0100, 4)
    push(len(raw), 8)
    for b in raw:
        push(b, 8)
    max_bits = data_bytes * 8
    for _ in range(min(4, max_bits - len(bits))):
        bits.append(0)
    while len(bits) % 8 != 0:
        bits.append(0)
    pad = [0xEC, 0x11]
    pi = 0
    while len(bits) < max_bits:
        push(pad[pi % 2], 8)
        pi += 1
    cw = []
    for i in range(0, len(bits), 8):
        v = 0
        for j in range(8):
            v = (v << 1) | bits[i + j]
        cw.append(v)
    blocks, eccs, off = [], [], 0
    for _ in range(g1_blks):
        sl = cw[off:off + g1_data]
        off += g1_data
        blocks.append(sl)
        eccs.append(_rs_ecc(sl, ec_per_blk))
    inter = []
    for i in range(g1_data):
        for blk in blocks:
            inter.append(blk[i])
    for i in range(ec_per_blk):
        for ec in eccs:
            inter.append(ec[i])

    sz = 17 + ver * 4
    mat = [[-1] * sz for _ in range(sz)]
    res = [[0] * sz for _ in range(sz)]
    def set_m(r, c, dark, rsv=True):
        if 0 <= r < sz and 0 <= c < sz:
            mat[r][c] = 1 if dark else 0
            if rsv:
                res[r][c] = 1
    def finder(top, left):
        for r in range(-1, 8):
            for c in range(-1, 8):
                rr, cc = top + r, left + c
                if 0 <= rr < sz and 0 <= cc < sz:
                    border = r in (-1, 7) or c in (-1, 7)
                    dark = not border and (r in (0, 6) or c in (0, 6) or (2 <= r <= 4 and 2 <= c <= 4))
                    set_m(rr, cc, dark)
    finder(0, 0)
    finder(0, sz - 7)
    finder(sz - 7, 0)
    for i in range(8, sz - 8):
        d = (i % 2 == 0)
        if not res[6][i]: set_m(6, i, d)
        if not res[i][6]: set_m(i, 6, d)
    for r in align:
        for c in align:
            if res[r][c]: continue
            for dr in range(-2, 3):
                for dc in range(-2, 3):
                    set_m(r + dr, c + dc, abs(dr) == 2 or abs(dc) == 2 or (dr == 0 and dc == 0))
    set_m(4 * ver + 9, 8, True)
    for i in range(9):
        res[8][i] = 1
        res[i][8] = 1
    for i in range(sz - 8, sz):
        res[8][i] = 1
        res[i][8] = 1
    if ver >= 7:
        rem = ver
        for _ in range(12):
            rem = (rem << 1) ^ ((rem >> 11) * 0x1F25)
        vb = (ver << 12) | rem
        for i in range(18):
            d = ((vb >> i) & 1) == 1
            r, c = i // 3, sz - 11 + (i % 3)
            set_m(r, c, d)
            set_m(c, r, d)

    bstream = []
    for byte in inter:
        for i in range(7, -1, -1):
            bstream.append((byte >> i) & 1)
    bi, up = 0, True
    col = sz - 1
    while col >= 1:
        if col == 6:
            col -= 1
        for step in range(sz):
            row = (sz - 1 - step) if up else step
            for c in (col, col - 1):
                if not res[row][c]:
                    bit = bstream[bi] if bi < len(bstream) else 0
                    bi += 1
                    mat[row][c] = bit ^ 1 if (row + c) % 2 == 0 else bit
        up = not up
        col -= 2
    fb = 0x77C4
    fc1 = [(8,0),(8,1),(8,2),(8,3),(8,4),(8,5),(8,7),(8,8),(7,8),(5,8),(4,8),(3,8),(2,8),(1,8),(0,8)]
    fc2 = [(sz-1,8),(sz-2,8),(sz-3,8),(sz-4,8),(sz-5,8),(sz-6,8),(sz-7,8),(8,sz-8),(8,sz-7),(8,sz-6),(8,sz-5),(8,sz-4),(8,sz-3),(8,sz-2),(8,sz-1)]
    for i in range(15):
        d = 1 if ((fb >> (14 - i)) & 1) else 0
        mat[fc1[i][0]][fc1[i][1]] = d
        mat[fc2[i][0]][fc2[i][1]] = d

    q = 4
    tot = sz + q * 2
    paths = "".join(f"M{c+q},{r+q}h1v1h-1z" for r in range(sz) for c in range(sz) if mat[r][c] == 1)
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {tot} {tot}" width="{size_px}" height="{size_px}" shape-rendering="crispEdges"><rect width="{tot}" height="{tot}" fill="#ffffff"/><path d="{paths}" fill="#0f172a"/></svg>'

# =============================================================================
# Helpers: QR Security, Capacity, Geo
# =============================================================================
def sign_qr(qtype: str, code: str, nonce: str) -> str:
    core = f"NXB1:{qtype}:{code}:{nonce}"
    sig = hmac.new(QR_SECRET, core.encode(), hashlib.sha256).hexdigest()[:24].upper()
    return f"{core}:{sig}"

def verify_qr(token: str):
    parts = (token or "").strip().split(":")
    if len(parts) != 5 or parts[0] != "NXB1":
        return False, None, None, None, "Unrecognized QR token format"
    _, qtype, code, nonce, sig = parts
    core = f"NXB1:{qtype}:{code}:{nonce}"
    exp = hmac.new(QR_SECRET, core.encode(), hashlib.sha256).hexdigest()[:24].upper()
    if not hmac.compare_digest(sig, exp):
        return False, None, None, None, "QR signature verification failed (tampered)"
    return True, qtype, code, nonce, None

def classify_capacity(occ: int, cap: int):
    cap = max(1, cap)
    occ = max(0, min(cap, occ))
    ratio = occ / cap
    pct = round(ratio * 100)
    avail = max(0, cap - occ)
    if ratio >= 0.95: st, lbl = "FULL_BUS", "Full bus"
    elif ratio >= 0.75: st, lbl = "NEARLY_FULL", "Nearly full"
    elif ratio >= 0.40: st, lbl = "MODERATE_OCCUPANCY", "Moderate occupancy"
    else: st, lbl = "AVAILABLE_SEATS", "Available seats"
    return {"status": st, "label": lbl, "occupancyCount": occ, "capacity": cap, "availableSeats": avail, "occupancyPercent": pct}

def haversine_km(lat1, lon1, lat2, lon2):
    R = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = math.radians(lat2 - lat1), math.radians(lon2 - lon1)
    a = math.sin(dp / 2)**2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2)**2
    return 2 * R * math.asin(math.sqrt(a))

def compute_bearing(lat1, lon1, lat2, lon2):
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dl = math.radians(lon2 - lon1)
    y = math.sin(dl) * math.cos(p2)
    x = math.cos(p1) * math.sin(p2) - math.sin(p1) * math.cos(p2) * math.cos(dl)
    return (math.degrees(math.atan2(y, x)) + 360.0) % 360.0

# =============================================================================
# In-Memory Simulation State
# =============================================================================
LOCK = threading.Lock()
ROUTES = [
    {
        "id": "11111111-1111-1111-1111-111111111101",
        "route_number": "500-D",
        "route_name": "Hebbal to Silk Board (Demo)",
        "origin_name": "Hebbal",
        "destination_name": "Central Silk Board",
        "service_type": "Vajra AC",
        "total_distance_km": 24.5,
        "estimated_duration_min": 65,
        "road_path": [
            [13.0358, 77.5913], [13.0375, 77.5968], [13.0398, 77.6042], [13.0378, 77.6135],
            [13.0312, 77.6214], [13.0245, 77.6305], [13.0160, 77.6387], [13.0085, 77.6472],
            [13.0012, 77.6565], [12.9915, 77.6648], [12.9842, 77.6752], [12.9765, 77.6845],
            [12.9688, 77.6928], [12.9592, 77.6974], [12.9495, 77.6962], [12.9390, 77.6865],
            [12.9295, 77.6758], [12.9255, 77.6645], [12.9279, 77.6512], [12.9218, 77.6392],
            [12.9177, 77.6229]
        ],
        "stops": [
            {"id": "22222222-2222-2222-2222-222222220101", "stop_code": "HBL-01", "stop_name": "Hebbal", "stop_order": 1, "lat": 13.0358, "lon": 77.5913, "distance_from_start_km": 0.0, "is_major_hub": True, "nearby_facilities": ["Metro Feeder", "Restroom", "Shelter"]},
            {"id": "22222222-2222-2222-2222-222222220102", "stop_code": "KRP-02", "stop_name": "KR Puram", "stop_order": 2, "lat": 12.9915, "lon": 77.6648, "distance_from_start_km": 9.8, "is_major_hub": True, "nearby_facilities": ["Namma Metro", "Railway Station", "Restroom"]},
            {"id": "22222222-2222-2222-2222-222222220103", "stop_code": "MTH-03", "stop_name": "Marathahalli Bridge", "stop_order": 3, "lat": 12.9592, "lon": 77.6974, "distance_from_start_km": 15.2, "is_major_hub": True, "nearby_facilities": ["ATM", "Pharmacy", "Bus Shelter"]},
            {"id": "22222222-2222-2222-2222-222222220104", "stop_code": "HSR-04", "stop_name": "HSR Layout Agara", "stop_order": 4, "lat": 12.9279, "lon": 77.6512, "distance_from_start_km": 20.9, "is_major_hub": False, "nearby_facilities": ["Bus Shelter"]},
            {"id": "22222222-2222-2222-2222-222222220105", "stop_code": "SLK-05", "stop_name": "Central Silk Board", "stop_order": 5, "lat": 12.9177, "lon": 77.6229, "distance_from_start_km": 24.5, "is_major_hub": True, "nearby_facilities": ["Metro Interchange", "CCTV", "Shelter"]},
        ],
    },
    {
        "id": "11111111-1111-1111-1111-111111111102",
        "route_number": "335-E",
        "route_name": "Majestic to Whitefield (Demo)",
        "origin_name": "Kempegowda Bus Station (Majestic)",
        "destination_name": "Whitefield TTMC",
        "service_type": "Vajra AC",
        "total_distance_km": 21.8,
        "estimated_duration_min": 60,
        "road_path": [
            [12.9778, 77.5713], [12.9762, 77.5772], [12.9728, 77.5835], [12.9716, 77.5946],
            [12.9732, 77.6065], [12.9742, 77.6198], [12.9784, 77.6408], [12.9732, 77.6525],
            [12.9612, 77.6635], [12.9592, 77.6795], [12.9592, 77.6974], [12.9598, 77.7125],
            [12.9625, 77.7278], [12.9668, 77.7392], [12.9698, 77.7499]
        ],
        "stops": [
            {"id": "22222222-2222-2222-2222-222222220201", "stop_code": "KBS-01", "stop_name": "Kempegowda Bus Station (Majestic)", "stop_order": 1, "lat": 12.9778, "lon": 77.5713, "distance_from_start_km": 0.0, "is_major_hub": True, "nearby_facilities": ["Namma Metro", "BMTC TTMC", "Restroom", "Parking"]},
            {"id": "22222222-2222-2222-2222-222222220202", "stop_code": "MGR-02", "stop_name": "MG Road", "stop_order": 2, "lat": 12.9716, "lon": 77.5946, "distance_from_start_km": 3.1, "is_major_hub": True, "nearby_facilities": ["Namma Metro Purple Line", "ATM"]},
            {"id": "22222222-2222-2222-2222-222222220203", "stop_code": "IND-03", "stop_name": "Indiranagar", "stop_order": 3, "lat": 12.9784, "lon": 77.6408, "distance_from_start_km": 8.4, "is_major_hub": False, "nearby_facilities": ["Metro Station", "Food Kiosk"]},
            {"id": "22222222-2222-2222-2222-222222220204", "stop_code": "MTH-04", "stop_name": "Marathahalli Bridge", "stop_order": 4, "lat": 12.9592, "lon": 77.6974, "distance_from_start_km": 15.1, "is_major_hub": True, "nearby_facilities": ["ATM", "Pharmacy"]},
            {"id": "22222222-2222-2222-2222-222222220205", "stop_code": "WTF-05", "stop_name": "Whitefield TTMC", "stop_order": 5, "lat": 12.9698, "lon": 77.7499, "distance_from_start_km": 21.8, "is_major_hub": True, "nearby_facilities": ["TTMC Terminal", "Restroom", "EV Charging"]},
        ],
    },
    {
        "id": "11111111-1111-1111-1111-111111111103",
        "route_number": "356-C",
        "route_name": "Majestic to Electronic City (Demo)",
        "origin_name": "Kempegowda Bus Station (Majestic)",
        "destination_name": "Electronic City Phase 1",
        "service_type": "Ordinary",
        "total_distance_km": 19.4,
        "estimated_duration_min": 55,
        "road_path": [
            [12.9778, 77.5713], [12.9715, 77.5762], [12.9635, 77.5812], [12.9542, 77.5865],
            [12.9445, 77.5955], [12.9385, 77.6032], [12.9345, 77.6101], [12.9268, 77.6168],
            [12.9177, 77.6229], [12.9052, 77.6295], [12.8915, 77.6378], [12.8742, 77.6465],
            [12.8585, 77.6542], [12.8452, 77.6602]
        ],
        "stops": [
            {"id": "22222222-2222-2222-2222-222222220301", "stop_code": "KBS-01", "stop_name": "Kempegowda Bus Station (Majestic)", "stop_order": 1, "lat": 12.9778, "lon": 77.5713, "distance_from_start_km": 0.0, "is_major_hub": True, "nearby_facilities": ["Namma Metro", "BMTC TTMC"]},
            {"id": "22222222-2222-2222-2222-222222220302", "stop_code": "KRM-02", "stop_name": "Koramangala", "stop_order": 2, "lat": 12.9345, "lon": 77.6101, "distance_from_start_km": 7.2, "is_major_hub": True, "nearby_facilities": ["Bus Shelter", "ATM"]},
            {"id": "22222222-2222-2222-2222-222222220303", "stop_code": "SLK-03", "stop_name": "Central Silk Board", "stop_order": 3, "lat": 12.9177, "lon": 77.6229, "distance_from_start_km": 10.4, "is_major_hub": True, "nearby_facilities": ["Metro Interchange"]},
            {"id": "22222222-2222-2222-2222-222222220304", "stop_code": "ELC-04", "stop_name": "Electronic City Phase 1", "stop_order": 4, "lat": 12.8452, "lon": 77.6602, "distance_from_start_km": 19.4, "is_major_hub": True, "nearby_facilities": ["Tech Park Shuttle", "Restroom"]},
        ],
    },
]

BUSES = [
    {"busId": "33333333-3333-3333-3333-333333330001", "fleetNumber": "DEMO-BMTC-500D-1", "registrationNumber": "KA-01-DEMO-5001", "routeId": ROUTES[0]["id"], "vehicleType": "Vajra AC", "capacity": 42, "occupancyCount": 14, "serviceStatus": "ON_TIME", "speedKmh": 28.0, "wpIdx": 0, "sub": 0.0, "dwellTicks": 0, "heading": 90.0, "movementStatus": "Moving", "trafficNote": "Normal ORR flow"},
    {"busId": "33333333-3333-3333-3333-333333330002", "fleetNumber": "DEMO-BMTC-335E-1", "registrationNumber": "KA-01-DEMO-3351", "routeId": ROUTES[1]["id"], "vehicleType": "Vajra AC", "capacity": 42, "occupancyCount": 34, "serviceStatus": "ON_TIME", "speedKmh": 24.5, "wpIdx": 3, "sub": 0.2, "dwellTicks": 0, "heading": 90.0, "movementStatus": "Moving", "trafficNote": "Moderate MG Road traffic"},
    {"busId": "33333333-3333-3333-3333-333333330003", "fleetNumber": "DEMO-BMTC-356C-1", "registrationNumber": "KA-01-DEMO-3561", "routeId": ROUTES[2]["id"], "vehicleType": "Ordinary", "capacity": 50, "occupancyCount": 49, "serviceStatus": "DELAYED", "speedKmh": 16.5, "wpIdx": 6, "sub": 0.4, "dwellTicks": 0, "heading": 150.0, "movementStatus": "Delayed", "trafficNote": "Silk Board junction congestion"},
]

USERS = {
    "demo-passenger-1": {"id": "44444444-4444-4444-4444-444444440001", "firebase_uid": "demo-passenger-1", "email": "passenger@nexabus.in", "phone_number": "+91-9876543210", "display_name": "Aarav Sharma (Demo)", "role": "passenger", "passenger_code": "NB-USR-DEMO01", "notifications_enabled": True, "is_active": True},
    "demo-driver-1": {"id": "44444444-4444-4444-4444-444444440002", "firebase_uid": "demo-driver-1", "email": "driver@nexabus.in", "phone_number": "+91-9876543211", "display_name": "Ramesh Kumar (Driver)", "role": "driver", "passenger_code": "NB-DRV-DEMO01", "notifications_enabled": True, "is_active": True},
    "demo-admin-1": {"id": "44444444-4444-4444-4444-444444440003", "firebase_uid": "demo-admin-1", "email": "admin@nexabus.in", "phone_number": "+91-9876543212", "display_name": "NexaBus Operations Admin", "role": "admin", "passenger_code": "NB-ADM-DEMO01", "notifications_enabled": True, "is_active": True},
}

PASSES = {
    "demo-passenger-1": {
        "id": "77777777-7777-7777-7777-777777770001",
        "pass_code": f"NB-PASS-{secrets.token_hex(5).upper()}",
        "user_uid": "demo-passenger-1",
        "pass_type": "MONTHLY_ALL_ROUTES",
        "status": "ACTIVE",
        "valid_from": datetime.now(timezone.utc).isoformat(),
        "valid_until": (datetime.now(timezone.utc) + timedelta(days=30)).isoformat(),
        "nonce": secrets.token_hex(16),
        "last_scanned_at": None,
    }
}

TICKETS = []
SCAN_HISTORY = []
DRIVER = {
    "id": "55555555-5555-5555-5555-555555550001",
    "employee_code": "BMTC-DRV-5001",
    "full_name": "Ramesh Kumar",
    "license_number": "KA01-20190045123",
    "assigned_bus_id": BUSES[0]["busId"],
    "assigned_route_id": ROUTES[0]["id"],
    "service_status": "ON_DUTY",
}
SERVICE_REPORTS = []
NOTIFICATIONS = [
    {"id": "66666666-6666-6666-6666-666666660001", "title": "Outer Ring Road Traffic Advisory (Demo)", "body": "Route 500-D buses may experience a 5-8 min delay near Marathahalli Bridge.", "notification_type": "BUS_DELAY", "is_read": False, "created_at": datetime.now(timezone.utc).isoformat()},
    {"id": "66666666-6666-6666-6666-666666660002", "title": "Bus Approaching: Route 500-D", "body": "DEMO-BMTC-500D-1 is 2 mins away from Hebbal.", "notification_type": "BUS_APPROACHING", "is_read": False, "created_at": datetime.now(timezone.utc).isoformat()},
]
FAVOURITES = [
    {"id": "fav-1", "favourite_type": "route", "route_number": "500-D", "route_name": "Hebbal to Silk Board (Demo)"},
    {"id": "fav-2", "favourite_type": "stop", "stop_name": "Marathahalli Bridge", "stop_code": "MTH-03"},
]

def _sim_loop():
    tick_sec = 1.2
    while True:
        time.sleep(tick_sec)
        with LOCK:
            for b in BUSES:
                route = next((r for r in ROUTES if r["id"] == b["routeId"]), ROUTES[0])
                path = route.get("road_path") or [[s["lat"], s["lon"]] for s in route["stops"]]
                if len(path) < 2:
                    continue
                if b["serviceStatus"] == "BREAKDOWN":
                    b["speedKmh"] = 0.0
                    b["movementStatus"] = "Stopped"
                    b["trafficNote"] = "Breakdown reported"
                    continue

                if b["dwellTicks"] > 0:
                    b["dwellTicks"] -= 1
                    b["speedKmh"] = 0.0
                    b["movementStatus"] = "Stopped"
                    continue

                p1 = path[b["wpIdx"] % len(path)]
                p2 = path[(b["wpIdx"] + 1) % len(path)]
                seg_km = max(0.05, haversine_km(p1[0], p1[1], p2[0], p2[1]))
                b["heading"] = round(compute_bearing(p1[0], p1[1], p2[0], p2[1]), 1)

                # Realistic city-bus speed (20-38 km/h, slower in congestion/signals)
                is_congested = (b["wpIdx"] % 5 == 3) or b["serviceStatus"] == "DELAYED"
                target_speed = 14.0 if is_congested else (24.0 + (b["wpIdx"] % 4) * 3.5)
                b["speedKmh"] = round(target_speed, 1)
                b["movementStatus"] = "Delayed" if is_congested else "Moving"
                b["trafficNote"] = "Signal / junction congestion" if is_congested else "Smooth road flow"

                # Advance fraction along current road segment
                step_km = (target_speed / 3600.0) * tick_sec * 3.0  # 3x simulation pace for visible smooth motion
                b["sub"] += step_km / seg_km
                if b["sub"] >= 1.0:
                    b["sub"] = 0.0
                    b["wpIdx"] = (b["wpIdx"] + 1) % len(path)
                    nxt = path[b["wpIdx"]]
                    # Pause at bus stops for boarding/alighting
                    at_stop = next((s for s in route["stops"] if haversine_km(nxt[0], nxt[1], s["lat"], s["lon"]) < 0.12), None)
                    if at_stop:
                        b["dwellTicks"] = 5
                        b["speedKmh"] = 0.0
                        b["movementStatus"] = "Stopped"
                        b["trafficNote"] = f"Boarding at {at_stop['stop_name']}"

def get_live_buses():
    now = datetime.now(timezone.utc).isoformat()
    out = []
    for b in BUSES:
        route = next((r for r in ROUTES if r["id"] == b["routeId"]), ROUTES[0])
        path = route.get("road_path") or [[s["lat"], s["lon"]] for s in route["stops"]]
        p1 = path[b["wpIdx"] % len(path)]
        p2 = path[(b["wpIdx"] + 1) % len(path)]
        t = min(1.0, max(0.0, b["sub"]))
        lat = round(p1[0] + (p2[0] - p1[0]) * t, 6)
        lon = round(p1[1] + (p2[1] - p1[1]) * t, 6)

        # Find nearest upcoming stop
        upcoming_stop = route["stops"][-1]
        min_dist = 999.0
        for s in route["stops"]:
            d = haversine_km(lat, lon, s["lat"], s["lon"])
            if d < min_dist:
                min_dist = d
                upcoming_stop = s
        dist = round(min_dist, 2)
        eta_min = max(1, round((dist / max(12.0, b["speedKmh"] or 20.0)) * 60))
        out.append({
            "busId": b["busId"],
            "fleetNumber": b["fleetNumber"],
            "registrationNumber": b["registrationNumber"],
            "routeId": route["id"],
            "routeNumber": route["route_number"],
            "routeName": route["route_name"],
            "originName": route["origin_name"],
            "destinationName": route["destination_name"],
            "vehicleType": b["vehicleType"],
            "capacity": b["capacity"],
            "occupancyCount": b["occupancyCount"],
            "capacityInfo": classify_capacity(b["occupancyCount"], b["capacity"]),
            "serviceStatus": b["serviceStatus"],
            "movementStatus": b["movementStatus"],
            "trafficNote": b["trafficNote"],
            "latitude": lat,
            "longitude": lon,
            "speedKmh": b["speedKmh"],
            "heading": b["heading"],
            "gpsTimestamp": now,
            "status": "DELAYED" if b["movementStatus"] == "Delayed" else ("OFFLINE" if b["serviceStatus"] == "BREAKDOWN" else "LIVE"),
            "isDemo": True,
            "dataSource": "DEMO_SIMULATION",
            "distanceToNextStopKm": dist,
            "nextStop": {"stopName": upcoming_stop["stop_name"], "etaMinutes": eta_min},
        })
    return out

def format_pass(p, u):
    tok = sign_qr("PASS", p["pass_code"], p["nonce"])
    days_left = max(0, (datetime.fromisoformat(p["valid_until"]) - datetime.now(timezone.utc)).days)
    return {
        "id": p["id"],
        "passCode": p["pass_code"],
        "passengerId": u["passenger_code"],
        "passengerName": u["display_name"],
        "passengerEmail": u["email"],
        "passType": p["pass_type"],
        "status": p["status"],
        "validFrom": p["valid_from"],
        "validUntil": p["valid_until"],
        "daysRemaining": days_left,
        "isDemo": True,
        "qrToken": tok,
        "qrSvg": generate_qr_svg(tok, 220),
    }

class SimHandler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        pass

    def _send_json(self, code, payload):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _read_json(self):
        n = int(self.headers.get("Content-Length", "0"))
        if n == 0:
            return {}
        return json.loads(self.rfile.read(n).decode("utf-8"))

    def _user(self):
        uid = self.headers.get("x-demo-user", "demo-passenger-1")
        role = self.headers.get("x-demo-role", "passenger")
        u = USERS.get(uid) or USERS["demo-passenger-1"]
        return uid, role, u

    def _serve_static(self, base_dir: pathlib.Path, rel_path: str):
        if rel_path == "" or rel_path.endswith("/"):
            rel_path += "index.html"
        target = (base_dir / rel_path.lstrip("/")).resolve()
        if not str(target).startswith(str(base_dir.resolve())) or not target.is_file():
            self._send_json(404, {"error": "File not found"})
            return
        mime, _ = mimetypes.guess_type(str(target))
        data = target.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", mime or "application/octet-stream")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET,POST,PATCH,DELETE,OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type,Authorization,x-demo-user,x-demo-role,x-admin-api-key")
        self.end_headers()

    def do_GET(self):
        parsed = urlparse(self.path)
        p = parsed.path
        qs = parse_qs(parsed.query)
        uid, role, u = self._user()

        with LOCK:
            if p == "/health":
                return self._send_json(200, {"service": "nexabus-simulation", "status": "ok", "transitMode": "DEMO"})
            if p == "/api/v1/live/buses":
                return self._send_json(200, {"mode": "DEMO", "isSimulated": True, "buses": get_live_buses()})
            if p == "/api/v1/routes":
                return self._send_json(200, {"routes": ROUTES})
            if p.startswith("/api/v1/routes/"):
                rid = p.split("/")[-1]
                r = next((x for x in ROUTES if x["id"] == rid), None)
                return self._send_json(200, {"route": r, "stops": r["stops"] if r else [], "roadPath": r.get("road_path", []) if r else []})
            if p == "/api/v1/stops/search":
                q = unquote(qs.get("q", [""])[0]).lower()
                stops = []
                for r in ROUTES:
                    for s in r["stops"]:
                        if not q or q in s["stop_name"].lower():
                            stops.append({**s, "route_id": r["id"], "route_number": r["route_number"], "route_name": r["route_name"]})
                return self._send_json(200, {"count": len(stops), "stops": stops})
            if p.startswith("/api/v1/stops/") and p.endswith("/arrivals"):
                sid = p.split("/")[-2]
                arrivals = []
                for b in get_live_buses():
                    arrivals.append({"routeNumber": b["routeNumber"], "fleetNumber": b["fleetNumber"], "etaMinutes": b["nextStop"]["etaMinutes"], "distanceKm": b["distanceToNextStopKm"], "status": b["status"], "isDemo": True})
                return self._send_json(200, {"stopId": sid, "arrivals": arrivals})
            if p.startswith("/api/v1/stops/"):
                sid = p.split("/")[-1]
                found = None
                for r in ROUTES:
                    for s in r["stops"]:
                        if s["id"] == sid:
                            found = s
                            break
                if not found:
                    return self._send_json(404, {"error": "Stop not found"})
                dist_m = None
                if "lat" in qs and "lng" in qs:
                    dist_m = round(haversine_km(float(qs["lat"][0]), float(qs["lng"][0]), found["lat"], found["lon"]) * 1000)
                avail_routes = [r for r in ROUTES if any(st["stop_name"] == found["stop_name"] for st in r["stops"])]
                return self._send_json(200, {"stop": {**found, "distanceFromUserMeters": dist_m}, "availableRoutes": avail_routes})
            if p == "/api/v1/passes/me":
                ps = PASSES.get(uid) or PASSES["demo-passenger-1"]
                return self._send_json(200, {"pass": format_pass(ps, u)})
            if p == "/api/v1/tickets/estimate":
                rid = qs.get("routeId", [""])[0]
                f_id = qs.get("fromStopId", [""])[0]
                t_id = qs.get("toStopId", [""])[0]
                r = next((x for x in ROUTES if x["id"] == rid), ROUTES[0])
                s1 = next((s for s in r["stops"] if s["id"] == f_id), r["stops"][0])
                s2 = next((s for s in r["stops"] if s["id"] == t_id), r["stops"][-1])
                dist = max(1.0, abs(s2["distance_from_start_km"] - s1["distance_from_start_km"]))
                fare = max(15, round((20 + dist * 3.0) / 5) * 5) if "AC" in r["service_type"] else max(10, round((10 + dist * 1.75) / 5) * 5)
                return self._send_json(200, {"distanceKm": round(dist, 2), "fareInr": fare, "paymentNotice": "Demo payment mode active — no real money is charged."})
            if p == "/api/v1/tickets/history":
                return self._send_json(200, {"count": len(TICKETS), "tickets": TICKETS})
            if p.startswith("/api/v1/tickets/"):
                tid = p.split("/")[-1]
                t = next((x for x in TICKETS if x["id"] == tid), None)
                return self._send_json(200 if t else 404, {"ticket": t} if t else {"error": "Ticket not found"})
            if p == "/api/v1/qr/history":
                if role not in ("driver", "admin"):
                    return self._send_json(403, {"error": "Driver or administrator privileges required"})
                return self._send_json(200, {"count": len(SCAN_HISTORY), "scans": SCAN_HISTORY})
            if p == "/api/v1/driver/dashboard":
                if role not in ("driver", "admin"):
                    return self._send_json(403, {"error": "Driver or administrator privileges required"})
                bus = BUSES[0]
                route = ROUTES[0]
                return self._send_json(200, {
                    "driver": {**DRIVER, "fleet_number": bus["fleetNumber"], "registration_number": bus["registrationNumber"], "vehicle_type": bus["vehicleType"], "route_number": route["route_number"], "route_name": route["route_name"], "occupancy_count": bus["occupancyCount"], "capacityInfo": classify_capacity(bus["occupancyCount"], bus["capacity"])},
                    "stops": route["stops"],
                    "scans": SCAN_HISTORY,
                    "reports": SERVICE_REPORTS,
                })
            if p == "/api/v1/profile":
                return self._send_json(200, {"profile": u})
            if p == "/api/v1/profile/journey-history":
                journeys = [{"reference_code": t["ticket_code"], "trip_type": "TICKET", "route_number": t["route_number"], "from_stop_name": t["from_stop_name"], "to_stop_name": t["to_stop_name"], "status": t["status"], "created_at": t["created_at"]} for t in TICKETS]
                return self._send_json(200, {"count": len(journeys), "journeys": journeys})
            if p == "/api/v1/favourites":
                return self._send_json(200, {"favourites": FAVOURITES})
            if p == "/api/v1/notifications":
                t_filter = qs.get("type", ["ALL"])[0]
                items = [n for n in NOTIFICATIONS if t_filter == "ALL" or n["notification_type"] == t_filter]
                return self._send_json(200, {"notifications": items})
            if p == "/api/v1/admin/status":
                return self._send_json(200, {"database": {"ok": True, "postgis": "SIMULATION"}, "transitMode": "DEMO", "isSimulated": True, "devices": []})
            if p == "/api/v1/admin/stats":
                return self._send_json(200, {"stats": {"activeBuses": len(BUSES), "activeRoutes": len(ROUTES), "totalStops": sum(len(r["stops"]) for r in ROUTES), "passengers": 1, "drivers": 1, "activePasses": len(PASSES), "totalTickets": len(TICKETS), "totalQrScans": len(SCAN_HISTORY), "openServiceReports": len([r for r in SERVICE_REPORTS if r["status"] == "OPEN"])}})
            if p == "/api/v1/admin/users":
                return self._send_json(200, {"users": list(USERS.values())})
            if p == "/api/v1/admin/drivers":
                return self._send_json(200, {"drivers": [{**DRIVER, "fleet_number": BUSES[0]["fleetNumber"], "route_number": ROUTES[0]["route_number"]}]})
            if p == "/api/v1/admin/passes":
                return self._send_json(200, {"passes": [{**v, "display_name": USERS["demo-passenger-1"]["display_name"]} for v in PASSES.values()]})
            if p == "/api/v1/admin/tickets":
                return self._send_json(200, {"tickets": [{**t, "passenger_name": USERS["demo-passenger-1"]["display_name"]} for t in TICKETS]})
            if p == "/api/v1/admin/qr-scans":
                return self._send_json(200, {"scans": SCAN_HISTORY})
            if p == "/api/v1/admin/reports":
                return self._send_json(200, {"reports": [{**r, "driver_name": DRIVER["full_name"]} for r in SERVICE_REPORTS]})

        if p == "/admin" or p.startswith("/admin/"):
            return self._serve_static(ADMIN_DIR, p[len("/admin"):])
        return self._serve_static(WEB_DIR, p)

    def do_POST(self):
        p = urlparse(self.path).path
        body = self._read_json()
        uid, role, u = self._user()

        with LOCK:
            if p == "/api/v1/passes/renew":
                ps = PASSES.get(uid) or PASSES["demo-passenger-1"]
                ps["pass_type"] = body.get("passType", ps["pass_type"])
                ps["status"] = "ACTIVE"
                ps["nonce"] = secrets.token_hex(16)
                ps["valid_until"] = (datetime.now(timezone.utc) + timedelta(days=30)).isoformat()
                return self._send_json(200, {"pass": format_pass(ps, u)})

            if p == "/api/v1/tickets/book":
                r = next((x for x in ROUTES if x["id"] == body.get("routeId")), ROUTES[0])
                s1 = next((s for s in r["stops"] if s["id"] == body.get("fromStopId")), r["stops"][0])
                s2 = next((s for s in r["stops"] if s["id"] == body.get("toStopId")), r["stops"][-1])
                dist = max(1.0, abs(s2["distance_from_start_km"] - s1["distance_from_start_km"]))
                fare = max(15, round((20 + dist * 3.0) / 5) * 5) if "AC" in r["service_type"] else max(10, round((10 + dist * 1.75) / 5) * 5)
                code = f"NB-TKT-{secrets.token_hex(5).upper()}"
                nonce = secrets.token_hex(16)
                tok = sign_qr("TICKET", code, nonce)
                tkt = {
                    "id": secrets.token_hex(8),
                    "ticket_code": code,
                    "route_number": r["route_number"],
                    "route_name": r["route_name"],
                    "from_stop_name": s1["stop_name"],
                    "to_stop_name": s2["stop_name"],
                    "fare_inr": fare,
                    "payment_mode": "DEMO_PAYMENT",
                    "status": "VALID",
                    "nonce": nonce,
                    "journey_date": body.get("journeyDate", datetime.now().strftime("%Y-%m-%d")),
                    "valid_until": (datetime.now(timezone.utc) + timedelta(hours=12)).isoformat(),
                    "created_at": datetime.now(timezone.utc).isoformat(),
                    "qrToken": tok,
                    "qrSvg": generate_qr_svg(tok, 200),
                }
                TICKETS.insert(0, tkt)
                NOTIFICATIONS.insert(0, {"id": secrets.token_hex(6), "title": f"Ticket Confirmed: {r['route_number']}", "body": f"{s1['stop_name']} -> {s2['stop_name']} (Rs.{fare} Demo Payment). ID: {code}", "notification_type": "TICKET_CONFIRMATION", "is_read": False, "created_at": datetime.now(timezone.utc).isoformat()})
                return self._send_json(201, {"ticket": tkt})

            if p == "/api/v1/qr/validate":
                if role not in ("driver", "admin"):
                    return self._send_json(403, {"error": "Driver or administrator privileges required"})
                tok = body.get("qrToken")
                manual = body.get("manualCode", "").strip().upper()
                if tok:
                    ok, qtype, code, nonce, reason = verify_qr(tok)
                    if not ok:
                        SCAN_HISTORY.insert(0, {"target_code": tok[:32], "scan_target_type": "UNKNOWN", "result_status": "INVALID", "reason": reason, "passenger_name": None, "scanned_at": datetime.now(timezone.utc).isoformat()})
                        return self._send_json(400, {"valid": False, "status": "INVALID", "message": reason})
                else:
                    code = manual
                    nonce = None
                    qtype = "PASS" if code.startswith("NB-PASS-") else ("TICKET" if code.startswith("NB-TKT-") else "UNKNOWN")

                if qtype == "PASS":
                    ps = next((v for v in PASSES.values() if v["pass_code"] == code), None)
                    if not ps or (nonce and ps["nonce"] != nonce):
                        SCAN_HISTORY.insert(0, {"target_code": code, "scan_target_type": "PASS", "result_status": "INVALID", "reason": "Pass not found or superseded", "passenger_name": None, "scanned_at": datetime.now(timezone.utc).isoformat()})
                        return self._send_json(404, {"valid": False, "status": "INVALID", "message": "Bus pass not found or superseded"})
                    pu = USERS["demo-passenger-1"]
                    SCAN_HISTORY.insert(0, {"target_code": code, "scan_target_type": "PASS", "result_status": "VALID", "reason": "Verified", "passenger_name": pu["display_name"], "scanned_at": datetime.now(timezone.utc).isoformat()})
                    return self._send_json(200, {"valid": True, "status": "VALID", "message": "Valid Digital Bus Pass", "passenger": {"passengerId": pu["passenger_code"], "name": pu["display_name"], "email": pu["email"]}, "pass": {"passCode": ps["pass_code"], "passType": ps["pass_type"], "validUntil": ps["valid_until"]}})

                if qtype == "TICKET":
                    t = next((x for x in TICKETS if x["ticket_code"] == code), None)
                    if not t or (nonce and t["nonce"] != nonce):
                        return self._send_json(404, {"valid": False, "status": "INVALID", "message": "Digital ticket not found"})
                    if t["status"] == "USED":
                        SCAN_HISTORY.insert(0, {"target_code": code, "scan_target_type": "TICKET", "result_status": "DUPLICATE", "reason": "Already used", "passenger_name": USERS["demo-passenger-1"]["display_name"], "scanned_at": datetime.now(timezone.utc).isoformat()})
                        return self._send_json(200, {"valid": False, "status": "DUPLICATE", "message": "Ticket already used (duplicate scan blocked)."})
                    t["status"] = "USED"
                    pu = USERS["demo-passenger-1"]
                    SCAN_HISTORY.insert(0, {"target_code": code, "scan_target_type": "TICKET", "result_status": "VALID", "reason": "Marked USED", "passenger_name": pu["display_name"], "scanned_at": datetime.now(timezone.utc).isoformat()})
                    return self._send_json(200, {"valid": True, "status": "VALID", "message": "Valid Digital Ticket — Marked as Used", "passenger": {"passengerId": pu["passenger_code"], "name": pu["display_name"]}, "ticket": {"ticketCode": t["ticket_code"], "routeNumber": t["route_number"], "fromStop": t["from_stop_name"], "toStop": t["to_stop_name"], "fareInr": t["fare_inr"]}})

                return self._send_json(404, {"valid": False, "status": "INVALID", "message": "Unrecognized ID format"})

            if p == "/api/v1/driver/status":
                DRIVER["service_status"] = body.get("serviceStatus", DRIVER["service_status"])
                BUSES[0]["serviceStatus"] = "ON_TIME" if DRIVER["service_status"] == "ON_DUTY" else DRIVER["service_status"]
                if "occupancyCount" in body:
                    BUSES[0]["occupancyCount"] = int(body["occupancyCount"])
                return self._send_json(200, {"updated": True})

            if p == "/api/v1/driver/report":
                rpt = {"id": secrets.token_hex(6), "report_type": body.get("reportType", "DELAY"), "severity": body.get("severity", "MEDIUM"), "description": body.get("description", ""), "status": "OPEN", "created_at": datetime.now(timezone.utc).isoformat()}
                SERVICE_REPORTS.insert(0, rpt)
                NOTIFICATIONS.insert(0, {"id": secrets.token_hex(6), "title": f"Service Alert: {rpt['report_type']}", "body": rpt["description"], "notification_type": "BUS_DELAY" if rpt["report_type"] == "DELAY" else "SERVICE_DISRUPTION", "is_read": False, "created_at": datetime.now(timezone.utc).isoformat()})
                return self._send_json(201, {"report": rpt})

            if p == "/api/v1/notifications/mark-all-read":
                for n in NOTIFICATIONS:
                    n["is_read"] = True
                return self._send_json(200, {"updated": True})

            if p == "/api/v1/admin/provider-mode":
                return self._send_json(200, {"mode": "DEMO", "isSimulated": True})

        return self._send_json(404, {"error": "Endpoint not found in simulation"})

    def do_PATCH(self):
        p = urlparse(self.path).path
        body = self._read_json()
        _, _, u = self._user()
        with LOCK:
            if p == "/api/v1/profile":
                if "displayName" in body: u["display_name"] = body["displayName"]
                if "phoneNumber" in body: u["phone_number"] = body["phoneNumber"]
                if "notificationsEnabled" in body: u["notifications_enabled"] = body["notificationsEnabled"]
                return self._send_json(200, {"profile": u})
            if p.startswith("/api/v1/admin/reports/"):
                rid = p.split("/")[-1]
                for r in SERVICE_REPORTS:
                    if r["id"] == rid:
                        r["status"] = body.get("status", "RESOLVED")
                return self._send_json(200, {"updated": True})
        return self._send_json(200, {"updated": True})

if __name__ == "__main__":
    threading.Thread(target=_sim_loop, daemon=True).start()
    server = ThreadingHTTPServer(("127.0.0.1", PORT), SimHandler)
    print(f"NexaBus Live Simulation running at http://localhost:{PORT}/ (Admin: http://localhost:{PORT}/admin/)", flush=True)
    server.serve_forever()
