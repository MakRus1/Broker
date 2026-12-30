"""Замер первой страницы на изолированном стенде BRK-291."""
import argparse
from collections import Counter
import concurrent.futures
from datetime import datetime, timezone
import http.client
import json
import math
import sys
import threading
import time


def small_sample(rows):
    return [{"container_number": f"TEST{i:07}", "segments": 2} for i in range(1, rows + 1)]


def check_page(data, expected):
    return isinstance(data, list) and len(data) == len(expected) and all(
        isinstance(item, dict)
        and item.get("container_number") == ref["container_number"]
        and isinstance(item.get("route_segments"), list)
        and len(item["route_segments"]) == ref["segments"]
        for item, ref in zip(data, expected)
    )


def one(conn, headers, expected):
    start = time.perf_counter()
    try:
        conn.request("POST", "/api/v1/transportations/list",
                     '{"limit":50,"sort":"container_number","descending":false}', headers)
        res = conn.getresponse()
        raw = res.read()
        if res.status != 200:
            return str(res.status), None
        if not check_page(json.loads(raw)["items"], expected):
            return "rows", None
        return "ok", (time.perf_counter() - start) * 1000
    except (OSError, http.client.HTTPException, ValueError, KeyError, TypeError) as exc:
        conn.close()
        return type(exc).__name__, None


def measure(auth, workers, seconds, rows):
    headers = {"Content-Type": "application/json", "Cookie": auth["cookie"],
               "X-CSRF-Token": auth["csrf"], "Origin": "http://localhost:14080",
               "Host": "localhost:14080"}
    expected = small_sample(rows)
    start = {}

    def begin():
        start.update(utc=datetime.now(timezone.utc).isoformat(),
                     cpu=time.process_time(), clock=time.perf_counter())

    barrier = threading.Barrier(workers, action=begin, timeout=90)
    warm_errors = Counter()
    lock = threading.Lock()

    def worker(_):
        conn = http.client.HTTPConnection("web_bff", 8280, timeout=15)
        try:
            for _ in range(3):
                status, _ = one(conn, headers, expected)
                if status != "ok":
                    with lock:
                        warm_errors[status] += 1
                    barrier.abort()
                    return [], 0
            try:
                barrier.wait()
            except threading.BrokenBarrierError:
                return [], 0
            samples = []
            while time.perf_counter() < start["clock"] + seconds:
                samples.append(one(conn, headers, expected))
            return samples, time.perf_counter()
        finally:
            conn.close()

    with concurrent.futures.ThreadPoolExecutor(workers) as pool:
        results = list(pool.map(worker, range(workers)))
    if warm_errors:
        raise RuntimeError(f"Ошибка прогрева {dict(warm_errors)}")
    if "clock" not in start:
        raise RuntimeError("Ошибка синхронизации после прогрева: потоки не начали замер одновременно")
    elapsed = max(end for _, end in results) - start["clock"]
    samples = [v for values, _ in results for v in values]
    ok = sorted(t for status, t in samples if status == "ok")
    return dict(start_utc=start["utc"], concurrency=workers, seconds=elapsed,
                client_cpu_pct=100 * (time.process_time() - start["cpu"]) / elapsed,
                requests=len(samples), rps=len(samples) / elapsed, successful_rps=len(ok) / elapsed,
                errors=Counter(s for s, _ in samples if s != "ok"),
                **{f"p{p}_ms": ok[math.ceil(p * len(ok) / 100) - 1] if ok else None
                   for p in (50, 95, 99)})


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--isolated-100k", action="store_true")
    args = parser.parse_args()
    credentials = json.loads(sys.stdin.readline())
    full = args.isolated_100k
    for repeat in range(3 if full else 1):
        for workers in ([1, 10, 25, 50] if full else [1]):
            result = measure(credentials, workers, 60 if full else 1, 50 if full else 8)
            print(json.dumps(dict(repeat=repeat+1, **result)), flush=True)
            if result["errors"]:
                raise SystemExit("Ошибки ответов, нагрузка остановлена")
            if full and (repeat, workers) != (2, 50):
                time.sleep(20)
