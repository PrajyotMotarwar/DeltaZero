"""Optional Prometheus metrics instrumentation for DeltaZero backend."""
import time
from fastapi import Request, Response

try:
    from prometheus_client import Counter, Histogram, CONTENT_TYPE_LATEST, generate_latest
    HAS_PROM = True
    HTTP_REQUESTS = Counter(
        "deltazero_http_requests_total",
        "Total HTTP requests",
        ["method", "path", "status"],
    )
    HTTP_LATENCY = Histogram(
        "deltazero_http_request_duration_seconds",
        "HTTP request latency in seconds",
        ["method", "path"],
    )
    ML_INFERENCE_LATENCY = Histogram(
        "deltazero_ml_inference_seconds",
        "ML inference latency in seconds",
        ["model_id"],
    )
    SIMULATIONS_TOTAL = Counter(
        "deltazero_simulations_total",
        "Total simulation runs executed",
        ["engine"],
    )
except ImportError:
    HAS_PROM = False
    HTTP_REQUESTS = None
    HTTP_LATENCY = None
    ML_INFERENCE_LATENCY = None
    SIMULATIONS_TOTAL = None


async def metrics_middleware(request: Request, call_next):
    if not HAS_PROM or request.url.path == "/metrics":
        return await call_next(request)
    start = time.perf_counter()
    response = await call_next(request)
    elapsed = time.perf_counter() - start
    path = request.url.path
    HTTP_REQUESTS.labels(request.method, path, str(response.status_code)).inc()
    HTTP_LATENCY.labels(request.method, path).observe(elapsed)
    return response


def metrics_endpoint() -> Response:
    if not HAS_PROM:
        return Response(content="# prometheus_client not installed\n", media_type="text/plain", status_code=200)
    return Response(content=generate_latest(), media_type=CONTENT_TYPE_LATEST)
