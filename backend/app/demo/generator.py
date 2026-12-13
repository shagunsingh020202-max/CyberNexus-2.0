"""Synthetic network-flow generator (DEMONSTRATION DATA ONLY).

Everything produced here is invented: public-looking addresses come from the RFC 5737
documentation ranges (192.0.2.0/24, 198.51.100.0/24, 203.0.113.0/24) and city coordinates
are used only to place markers on the globe. Flow statistics follow plausible distributions
but are not measurements of any real network.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

BASE_TIME = pd.Timestamp("2026-03-01T00:00:00Z")

# (city, lat, lon, documentation /24, first host octet)
CITIES = [
    ("New York", 40.71, -74.01, "198.51.100", 1), ("Sao Paulo", -23.55, -46.63, "198.51.100", 31),
    ("London", 51.51, -0.13, "198.51.100", 61), ("Lagos", 6.52, 3.38, "198.51.100", 91),
    ("Moscow", 55.76, 37.62, "198.51.100", 121), ("Tokyo", 35.68, 139.69, "198.51.100", 151),
    ("Sydney", -33.87, 151.21, "198.51.100", 181), ("Toronto", 43.65, -79.38, "198.51.100", 211),
    ("Singapore", 1.35, 103.82, "203.0.113", 1), ("Dubai", 25.20, 55.27, "203.0.113", 31),
    ("Seoul", 37.57, 126.98, "203.0.113", 61), ("Johannesburg", -26.20, 28.05, "203.0.113", 91),
    ("Mexico City", 19.43, -99.13, "203.0.113", 121), ("Paris", 48.86, 2.35, "203.0.113", 151),
    ("Istanbul", 41.01, 28.98, "203.0.113", 181), ("Jakarta", -6.21, 106.85, "203.0.113", 211),
    ("San Francisco", 37.77, -122.42, "192.0.2", 1), ("Cairo", 30.04, 31.24, "192.0.2", 31),
    ("Bangkok", 13.76, 100.50, "192.0.2", 61), ("Buenos Aires", -34.60, -58.38, "192.0.2", 91),
    ("Stockholm", 59.33, 18.07, "192.0.2", 121), ("Hong Kong", 22.32, 114.17, "192.0.2", 151),
    ("Nairobi", -1.29, 36.82, "192.0.2", 181), ("Chicago", 41.88, -87.63, "192.0.2", 211),
]
CITY_BY_NAME = {c[0]: c for c in CITIES}
SITES = {"Mumbai DC": (19.08, 72.88), "Frankfurt DC": (50.11, 8.68)}
ATTACK_ORIGINS = ["Moscow", "Lagos", "Istanbul", "Jakarta", "Sao Paulo"]

SERVERS = {  # ip -> (site, main ports)
    "10.0.1.10": ("Mumbai DC", [443, 80]), "10.0.1.11": ("Mumbai DC", [443, 80]),
    "10.0.1.20": ("Mumbai DC", [5432, 3306]), "10.0.1.30": ("Frankfurt DC", [25, 587, 993]),
    "10.0.1.53": ("Frankfurt DC", [53]), "10.0.1.60": ("Frankfurt DC", [22, 3389]),
}
GATEWAY = ("10.0.0.1", "Mumbai DC")
WORKSTATIONS = [f"10.0.2.{i}" for i in range(10, 40)]


def _ext_ip(city: str, rng: np.random.Generator) -> str:
    _, _, _, net, first = CITY_BY_NAME[city]
    return f"{net}.{first + int(rng.integers(0, 29))}"


def _frame(n, src_ip, dst_ip, src_city, dst_city, dur, fwd, bwd, fb, bb, dport, syn, proto, label, atype, ts):
    total = fb + bb
    d = np.maximum(dur, 1e-3)
    df = pd.DataFrame({
        "timestamp": ts, "src_ip": src_ip, "dst_ip": dst_ip, "protocol": proto,
        "duration": d, "total_fwd_packets": fwd, "total_bwd_packets": bwd, "fwd_bytes": fb, "bwd_bytes": bb,
        "flow_bytes_per_s": total / d, "flow_packets_per_s": (fwd + bwd) / d,
        "dst_port": dport, "syn_flag_count": syn, "src_city": src_city, "dst_city": dst_city,
        "label": label, "attack_type": atype,
    })
    return df


def _geo(df: pd.DataFrame) -> pd.DataFrame:
    lat, lon = {}, {}
    for c in CITIES:
        lat[c[0]], lon[c[0]] = c[1], c[2]
    for s, (la, lo) in SITES.items():
        lat[s], lon[s] = la, lo
    for side in ("src", "dst"):
        df[f"{side}_lat"] = df[f"{side}_city"].map(lat)
        df[f"{side}_lon"] = df[f"{side}_city"].map(lon)
    return df


def generate(n_normal: int = 7300, seed: int = 42) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    scale = n_normal / 7300
    parts: list[pd.DataFrame] = []
    day = 24 * 3600

    def diurnal(n):
        # business-hour weighted timestamps (seconds since base)
        hours = rng.choice(24, size=n, p=_diurnal_p())
        return hours * 3600 + rng.uniform(0, 3600, n)

    def ts_of(sec):
        return (BASE_TIME + pd.to_timedelta(sec, unit="s")).strftime("%Y-%m-%dT%H:%M:%SZ")

    server_ips = list(SERVERS)
    # ---- normal traffic ------------------------------------------------------------
    def ext_clients(n):
        cities = rng.choice([c[0] for c in CITIES], n)
        return cities, np.array([_ext_ip(c, rng) for c in cities])

    # web (external -> web servers)
    n = int(n_normal * 0.42)
    cities, ips = ext_clients(n)
    dst = rng.choice(["10.0.1.10", "10.0.1.11"], n)
    fwd = rng.integers(4, 45, n); bwd = rng.integers(4, 70, n)
    parts.append(_frame(n, ips, dst, cities, [SERVERS[d][0] for d in dst], rng.lognormal(0.4, 0.9, n), fwd, bwd,
                        fwd * rng.normal(130, 30, n).clip(60), bwd * rng.normal(850, 250, n).clip(80),
                        rng.choice([443, 80], n, p=[0.85, 0.15]), rng.choice([1, 2], n, p=[0.95, 0.05]), "TCP",
                        "normal", "normal", ts_of(diurnal(n))))
    # bulk downloads / API
    n = int(n_normal * 0.05)
    cities, ips = ext_clients(n)
    dst = rng.choice(["10.0.1.10", "10.0.1.11"], n)
    fwd = rng.integers(300, 4000, n); bwd = rng.integers(2000, 30000, n)
    parts.append(_frame(n, ips, dst, cities, [SERVERS[d][0] for d in dst], rng.lognormal(3.4, 0.7, n), fwd, bwd,
                        fwd * 90, bwd * rng.normal(1100, 150, n).clip(200), np.full(n, 443), np.ones(n), "TCP",
                        "normal", "normal", ts_of(diurnal(n))))
    # workstation -> DB
    n = int(n_normal * 0.12)
    ws = rng.choice(WORKSTATIONS, n)
    fwd = rng.integers(6, 120, n); bwd = rng.integers(6, 200, n)
    parts.append(_frame(n, ws, np.full(n, "10.0.1.20"), np.full(n, "Mumbai DC"), np.full(n, "Mumbai DC"),
                        rng.lognormal(0.9, 0.8, n), fwd, bwd, fwd * 180, bwd * rng.normal(600, 200, n).clip(60),
                        rng.choice([5432, 3306], n), np.ones(n), "TCP", "normal", "normal", ts_of(diurnal(n))))
    # DNS
    n = int(n_normal * 0.22)
    ws = rng.choice(WORKSTATIONS, n)
    fwd = rng.integers(1, 3, n); bwd = rng.integers(1, 3, n)
    parts.append(_frame(n, ws, np.full(n, "10.0.1.53"), np.full(n, "Mumbai DC"), np.full(n, "Frankfurt DC"),
                        rng.uniform(0.005, 0.12, n), fwd, bwd, fwd * rng.normal(75, 12, n).clip(40),
                        bwd * rng.normal(180, 60, n).clip(60), np.full(n, 53), np.zeros(n), "UDP",
                        "normal", "normal", ts_of(diurnal(n))))
    # mail
    n = int(n_normal * 0.06)
    ws = rng.choice(WORKSTATIONS, n)
    fwd = rng.integers(10, 150, n); bwd = rng.integers(8, 100, n)
    parts.append(_frame(n, ws, np.full(n, "10.0.1.30"), np.full(n, "Mumbai DC"), np.full(n, "Frankfurt DC"),
                        rng.lognormal(1.4, 0.8, n), fwd, bwd, fwd * rng.normal(420, 150, n).clip(80),
                        bwd * rng.normal(300, 90, n).clip(60), rng.choice([25, 587, 993], n), np.ones(n), "TCP",
                        "normal", "normal", ts_of(diurnal(n))))
    # admin ssh / rdp sessions
    n = int(n_normal * 0.05)
    ws = rng.choice(WORKSTATIONS[:6], n)
    fwd = rng.integers(200, 3000, n); bwd = rng.integers(200, 3500, n)
    parts.append(_frame(n, ws, np.full(n, "10.0.1.60"), np.full(n, "Mumbai DC"), np.full(n, "Frankfurt DC"),
                        rng.lognormal(5.0, 0.8, n), fwd, bwd, fwd * rng.normal(110, 40, n).clip(50),
                        bwd * rng.normal(260, 90, n).clip(50), rng.choice([22, 3389], n, p=[0.8, 0.2]),
                        np.ones(n), "TCP", "normal", "normal", ts_of(diurnal(n))))
    # VPN / gateway
    n = int(n_normal * 0.06)
    cities, ips = ext_clients(n)
    fwd = rng.integers(20, 800, n); bwd = rng.integers(20, 1200, n)
    parts.append(_frame(n, ips, np.full(n, GATEWAY[0]), cities, np.full(n, GATEWAY[1]), rng.lognormal(3.8, 0.9, n),
                        fwd, bwd, fwd * rng.normal(300, 80, n).clip(60), bwd * rng.normal(500, 150, n).clip(60),
                        rng.choice([443, 500], n, p=[0.9, 0.1]), np.ones(n), "UDP", "normal", "normal",
                        ts_of(diurnal(n))))
    # workstation outbound browsing (internal -> external)
    n = int(n_normal * 0.02)
    ws = rng.choice(WORKSTATIONS, n)
    cities = rng.choice([c[0] for c in CITIES[:8]], n)
    fwd = rng.integers(5, 60, n); bwd = rng.integers(5, 120, n)
    parts.append(_frame(n, ws, np.array([_ext_ip(c, rng) for c in cities]), np.full(n, "Mumbai DC"), cities,
                        rng.lognormal(0.8, 0.9, n), fwd, bwd, fwd * rng.normal(150, 40, n).clip(60),
                        bwd * rng.normal(900, 300, n).clip(80), np.full(n, 443), np.ones(n), "TCP",
                        "normal", "normal", ts_of(diurnal(n))))

    # ---- attacks (each occurs in bursts) -------------------------------------------
    # port scan: 3 scanners, each sweeps a target with 1-3 packet probes
    for k, origin in enumerate(ATTACK_ORIGINS[:3]):
        n = max(int(85 * scale), 12)
        ip = _ext_ip(origin, rng)
        start = rng.uniform(2, 20) * 3600
        target = server_ips[k % 3]
        fwd = rng.integers(1, 4, n); bwd = rng.integers(0, 2, n)
        ports = rng.choice(np.arange(1, 65536), n)
        parts.append(_frame(n, np.full(n, ip), np.full(n, target), np.full(n, origin),
                            np.full(n, SERVERS[target][0]), rng.uniform(0.0005, 0.05, n), fwd, bwd,
                            fwd * rng.normal(60, 6, n).clip(40), bwd * 40, ports, rng.integers(1, 4, n), "TCP",
                            "attack", "port_scan", ts_of(start + np.sort(rng.uniform(0, 600, n)))))
    # SYN flood
    for origin in ATTACK_ORIGINS[1:3]:
        n = max(int(60 * scale), 8)
        ip = _ext_ip(origin, rng)
        start = rng.uniform(3, 20) * 3600
        fwd = rng.integers(2000, 60000, n); bwd = rng.integers(0, 40, n)
        dur = rng.uniform(0.5, 6, n)
        parts.append(_frame(n, np.full(n, ip), np.full(n, "10.0.1.10"), np.full(n, origin), np.full(n, "Mumbai DC"),
                            dur, fwd, bwd, fwd * 60, bwd * 60, rng.choice([80, 443], n),
                            (fwd * rng.uniform(0.85, 1.0, n)).astype(int), "TCP", "attack", "syn_flood",
                            ts_of(start + np.sort(rng.uniform(0, 420, n)))))
    # brute force on remote-access services
    for origin in ATTACK_ORIGINS[2:5]:
        n = max(int(70 * scale), 10)
        ip = _ext_ip(origin, rng)
        start = rng.uniform(1, 22) * 3600
        fwd = rng.integers(6, 14, n); bwd = rng.integers(5, 12, n)
        parts.append(_frame(n, np.full(n, ip), np.full(n, "10.0.1.60"), np.full(n, origin), np.full(n, "Frankfurt DC"),
                            rng.uniform(0.05, 0.7, n), fwd, bwd, fwd * rng.normal(95, 15, n).clip(50),
                            bwd * rng.normal(110, 20, n).clip(50), rng.choice([22, 3389], n, p=[0.7, 0.3]),
                            rng.integers(2, 5, n), "TCP", "attack", "brute_force",
                            ts_of(start + np.sort(rng.uniform(0, 900, n)))))
    # data exfiltration: workstation -> external host on unusual port
    for k in range(3):
        n = max(int(20 * scale), 4)
        w = WORKSTATIONS[10 + k]
        city = ["Moscow", "Lagos", "Istanbul"][k]
        dst = _ext_ip(city, rng)
        start = rng.uniform(1, 22) * 3600
        fwd = rng.integers(40000, 400000, n); bwd = rng.integers(500, 4000, n)
        parts.append(_frame(n, np.full(n, w), np.full(n, dst), np.full(n, "Mumbai DC"), np.full(n, city),
                            rng.uniform(120, 1800, n), fwd, bwd, fwd * rng.normal(1300, 80, n).clip(600),
                            bwd * 60, rng.choice([4444, 8443, 9001], n), np.ones(n), "TCP", "attack",
                            "data_exfiltration", ts_of(start + np.sort(rng.uniform(0, 3000, n)))))

    df = pd.concat(parts, ignore_index=True)
    df = _geo(df)
    for c in ("total_fwd_packets", "total_bwd_packets", "fwd_bytes", "bwd_bytes", "syn_flag_count"):
        df[c] = df[c].round().astype(int)
    for c in ("duration", "flow_bytes_per_s", "flow_packets_per_s"):
        df[c] = df[c].astype(float).round(4)
    df["dst_port"] = df["dst_port"].astype(int)
    df = df.sort_values("timestamp", kind="stable").reset_index(drop=True)
    df.insert(0, "flow_id", ["SYN-%06d" % i for i in range(len(df))])
    cols = ["flow_id", "timestamp", "src_ip", "dst_ip", "protocol", "duration", "total_fwd_packets",
            "total_bwd_packets", "fwd_bytes", "bwd_bytes", "flow_bytes_per_s", "flow_packets_per_s", "dst_port",
            "syn_flag_count", "src_lat", "src_lon", "src_city", "dst_lat", "dst_lon", "dst_city", "label",
            "attack_type"]
    return df[cols]


def _diurnal_p() -> np.ndarray:
    w = np.array([1, 1, 1, 1, 1, 2, 3, 5, 8, 10, 10, 9, 8, 9, 10, 10, 9, 7, 5, 4, 3, 2, 2, 1], float)
    return w / w.sum()
