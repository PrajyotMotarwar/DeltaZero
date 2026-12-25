import base64
import hmac
import os
import time
import uuid
from collections import defaultdict,deque
from fastapi import Request
from fastapi.responses import JSONResponse

requests=defaultdict(deque)


async def protect(request:Request,call_next):
    uid=uuid.uuid4().hex
    key=os.getenv("WORKSPACE_TOKEN","")
    if os.getenv("APP_ENV",os.getenv("DELTAZERO_ENV"))=="production" and len(key)<32:
        return JSONResponse({"detail":"Workspace authentication required"},503)
    if request.method in ("PUT","PATCH","POST","DELETE"):
        origin=request.headers.get("origin")
        allowed=os.getenv("CORS_ORIGINS","http://localhost:5173,http://127.0.0.1:5173").split(",")
        if origin and origin not in [v.strip() for v in allowed] and origin!=str(request.base_url).rstrip("/"):
            return JSONResponse({"detail":"Origin rejected"},403)
        length=request.headers.get("content-length","0")
        if not length.isdecimal() or int(length)>10_100_000:
            return JSONResponse({"detail":"Request too large"},413)
    supplied=request.headers.get("authorization","").encode()
    basic=b"Basic "+base64.b64encode(("deltazero:"+key).encode())
    if key and request.method!="OPTIONS" and not (hmac.compare_digest(supplied,("Bearer "+key).encode()) or hmac.compare_digest(supplied,basic)):
        return JSONResponse({"detail":"Workspace token required"},401,headers={"WWW-Authenticate":'Basic realm="DeltaZero"'})
    ip=request.client.host if request.client else "unknown"
    now=time.monotonic()
    q=requests[ip]
    while q and q[0]<now-60:
        q.popleft()
    if len(q)>=180:
        return JSONResponse({"detail":"Request limit exceeded"},429,headers={"Retry-After":"60"})
    q.append(now)
    result=await call_next(request)
    result.headers["X-Request-ID"]=uid
    result.headers["X-Content-Type-Options"]="nosniff"
    return result
