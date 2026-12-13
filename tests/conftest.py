import pytest
from fastapi.testclient import TestClient

from backend.app.demo.generator import generate


@pytest.fixture(scope="session")
def small_df():
    return generate(n_normal=1500, seed=7)


@pytest.fixture()
def env(tmp_path, monkeypatch, small_df):
    """Isolated data/model/dataset directories per test, with a small synthetic dataset."""
    monkeypatch.setenv("CYBERNEXUS_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.setenv("CYBERNEXUS_MODELS_DIR", str(tmp_path / "models"))
    monkeypatch.setenv("CYBERNEXUS_DATASETS_DIR", str(tmp_path / "datasets"))
    (tmp_path / "datasets").mkdir()
    small_df.to_csv(tmp_path / "datasets" / "synthetic_flows.csv", index=False)
    return tmp_path


@pytest.fixture()
def client(env):
    from backend.app.main import app
    with TestClient(app) as c:
        yield c


@pytest.fixture()
def trained(client):
    r = client.post("/api/model/train", json={"dataset_id": "synthetic-demo", "n_estimators": 60})
    assert r.status_code == 200, r.text
    return client


@pytest.fixture()
def analysed(trained):
    r = trained.post("/api/analysis/batch", json={"dataset_id": "synthetic-demo"})
    assert r.status_code == 201, r.text
    return trained, r.json()
