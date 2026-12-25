"""Run only with an explicitly designated disposable migrated test database."""
import os
import time
from uuid import uuid4

if os.getenv("DZ_TEST_SERVICES")!="1":
    raise SystemExit("Use an isolated test stack")

from fastapi.testclient import TestClient
from app.main import app
from app.sources import cache
from app.knowledge import ingest, search

assert cache.ping()
client=TestClient(app)
r=client.get("/api/v1/openf1/weather?session_key=9158")
assert r.status_code==200,r.status_code
assert client.get("/api/v1/openf1/weather?session_key=9158").json()["cache"]=="redis"
print("Redis hit")
p=dict(stops=[12],compounds=["soft","hard"])
job=client.post("/api/v1/simulations",json=dict(plans=[p,p])).json()
for _ in range(60):
    result=client.get("/api/v1/simulations/"+job["id"]).json()
    if result["state"]=="completed":
        break
    time.sleep(.5)
assert result["state"]=="completed",result["state"]
assert result["result"][0]["fastest_share"]==.5
print("Celery comparison completed")
name="fixture-"+uuid4().hex+".md"
ingest(("Practice fixture about aerodynamic drag "+name).encode(),name,2024,semantic=True)
assert search("air resistance",2024,True)[0]["name"]==name
print("Semantic retrieval passed")
