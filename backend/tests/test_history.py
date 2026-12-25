import json
import pytest
from fastapi.testclient import TestClient
from app import archive
from app.main import app

client = TestClient(app)


def test_missing_archive(tmp_path, monkeypatch):
    monkeypatch.setattr(archive, "DATA", tmp_path)
    assert client.get("/api/v1/history/calendar").status_code == 503
    (tmp_path/"calendar.json").write_text("[]")
    assert client.get("/api/v1/history/race/1").status_code == 404


def test_prediction(tmp_path, monkeypatch):
    monkeypatch.setattr(archive, "DATA", tmp_path)
    (tmp_path/"models.json").write_text(json.dumps(dict(coefficients=[1,0,0],intercept=1,grid_prob=[3,1])))
    path = "/api/v1/history/predict?previous=90&earlier=88&field=2&lap="
    assert client.get(path+"2").status_code == 422
    answer = client.get(path+"3").json()
    assert answer["seconds"] == 91
    assert answer["win_by_grid"] == [.75,.25]


@pytest.mark.skipif(not (archive.DATA/"models.json").exists(), reason="requires local training")
def test_supplied_data():
    def get(path):
        response = client.get("/api/v1/history/"+path)
        assert response.status_code == 200
        return response.json()
    assert len(get("calendar")) > 1000
    assert get("race/1144")["results"][0][1] == "Lando Norris"
    assert get("race/1")["results"]
    assert len(get("tracks")) > 20
    assert len(get("replay")["points"]) > 50
    assert sum(get("predict?lap=3&previous=90&earlier=91")["win_by_grid"]) == pytest.approx(1)
