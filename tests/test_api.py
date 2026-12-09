from fastapi.testclient import TestClient

from app.main import app


def test_health_and_homepage():
    with TestClient(app) as client:
        r = client.get("/api/health")
        assert r.status_code == 200
        assert r.json()["status"] == "ok"

        home = client.get("/")
        assert home.status_code == 200
        assert "SIGRCMAX Stream" in home.text


def test_videos_channels_and_communities():
    with TestClient(app) as client:
        v = client.get("/api/videos")
        assert v.status_code == 200
        videos = v.json()["videos"]
        assert len(videos) >= 8

        ch = client.get("/api/channels")
        assert ch.status_code == 200
        assert len(ch.json()["channels"]) >= 5

        com = client.get("/api/communities")
        assert com.status_code == 200
        assert len(com.json()["communities"]) >= 2


def test_auth_and_moderation_access():
    with TestClient(app) as client:
        login = client.post("/api/auth/login", json={"identifier": "sigrcmax_head", "password": "sigrcmax"})
        assert login.status_code == 200
        token = login.json()["token"]
        headers = {"Authorization": f"Bearer {token}"}

        queue = client.get("/api/moderation/queue", headers=headers)
        assert queue.status_code == 200
        assert "videos" in queue.json()

        team = client.get("/api/admin/team", headers=headers)
        assert team.status_code == 200
        assert len(team.json()["users"]) >= 4
