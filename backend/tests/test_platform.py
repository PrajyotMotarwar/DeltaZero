import httpx
import pytest
from fastapi.testclient import TestClient
from app import sources,jobs
from app.main import app

client=TestClient(app)


def test_sources(monkeypatch):
    monkeypatch.setattr(sources,"memory",{})
    monkeypatch.setattr(sources,"last",{})
    monkeypatch.setattr(sources,"cache",None)
    def stream(method,url,params,timeout):
        assert url.endswith("/weather") and params=={"session_key":123}
        return httpx.Client(transport=httpx.MockTransport(lambda request:httpx.Response(200,json=[{"track_temperature":41}]))).stream(method,url)
    monkeypatch.setattr(httpx,"stream",stream)
    path="/api/v1/openf1/weather?session_key=123"
    assert client.get(path).json()["data"][0]["track_temperature"]==41
    assert client.get(path).json()["cache"]=="memory"
    assert client.get("/api/v1/openf1/car_data?session_key=123").status_code==422
    assert client.get("/api/v1/openf1/unknown").status_code==404


def test_scenario():
    p=dict(stops=[15],compounds=["medium","hard"])
    s=jobs.Scenario(plans=[p,p])
    result=jobs.compare(s)
    assert result==jobs.compare(s)
    assert result[0]["fastest_share"]==.5
    assert jobs.compare(s,lambda n:False) is None
    with pytest.raises(ValueError):
        jobs.Scenario(plans=[p,dict(p,stops=[53])])


def test_key(monkeypatch):
    monkeypatch.setenv("WORKSPACE_TOKEN","example")
    assert client.get("/api/v1/health").status_code==401
    assert client.get("/api/v1/health",headers={"Authorization":"Bearer example"}).status_code==200


def test_documents(tmp_path,monkeypatch):
    from app import knowledge
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    engine=create_engine("sqlite:///"+str(tmp_path/"test.db"))
    knowledge.Passage.__table__.create(engine)
    monkeypatch.setattr(knowledge,"SessionLocal",sessionmaker(engine))
    path="/api/v1/knowledge?year=2027"
    doc={"file":("example.md",b"Example regulation test passage")}
    assert client.post(path,files=doc).json()["chunks"]==1
    assert client.post(path,files=doc).json()["duplicate"]
    assert client.get(path+"&q=passage").json()[0]["page"]==1
    assert not client.get("/api/v1/knowledge?year=2026&q=passage").json()
    reply=client.post("/api/v1/ai/ask",json={"question":"test regulation"}).json()
    assert reply["citations"][0]["name"]=="example.md"
