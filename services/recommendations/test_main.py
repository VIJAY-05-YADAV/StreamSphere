from fastapi.testclient import TestClient
from main import app
client=TestClient(app)

def test_cold_start_fallback():
    r=client.post("/recommendations",json={"history":[],"catalog":[{"id":"1","title":"A"},{"id":"2","title":"B"}]})
    assert r.status_code==200
    assert r.json()["strategy"]=="trending_fallback"
    assert len(r.json()["items"])==2

def test_personalized_excludes_watched():
    r=client.post("/recommendations",json={"history":[{"content_id":"1","category":"Drama","seconds":500}],"catalog":[{"id":"1","title":"Seen","category":"Drama"},{"id":"2","title":"New","category":"Drama"}]})
    assert r.json()["items"][0]["id"]=="2"

def test_reject_invalid_media_type():
    r=client.post("/media/validate",json={"filename":"x.exe","mime_type":"application/octet-stream","size_bytes":100})
    assert r.status_code==415
