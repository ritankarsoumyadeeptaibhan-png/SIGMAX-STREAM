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


def test_demo_switch_blocked_and_role_codes():
    import uuid

    with TestClient(app) as client:
        blocked = client.post("/api/auth/demo-switch", json={"user_id": "user_head"})
        assert blocked.status_code == 403

        suf = uuid.uuid4().hex[:6]
        # Creator master password grants head_admin
        r_head = client.post(
            "/api/auth/register",
            json={
                "username": f"ritankar_{suf}",
                "email": f"ritankar_{suf}@sigrcmax.os",
                "display_name": "Ritankar Chakraborty",
                "password": "PLX-TAIQ-BLZ-DA-LD-SV-KM.RC",
            },
        )
        assert r_head.status_code == 200
        assert r_head.json()["user"]["role"] == "head_admin"

        # Moderator code grants moderator
        r_mod = client.post(
            "/api/auth/register",
            json={
                "username": f"mod_{suf}",
                "email": f"mod_{suf}@sigrcmax.os",
                "display_name": "Guard Mod",
                "password": "strongpass123",
                "role_code": "SIG-MOD-GUARD-2026-RC",
            },
        )
        assert r_mod.status_code == 200
        assert r_mod.json()["user"]["role"] == "moderator"

        # Standard signup defaults to creator and can create + edit a channel
        r_user = client.post(
            "/api/auth/register",
            json={
                "username": f"user_{suf}",
                "email": f"user_{suf}@sigrcmax.os",
                "display_name": "Normal Creator",
                "password": "normalpassword",
            },
        )
        assert r_user.status_code == 200
        assert r_user.json()["user"]["role"] == "creator"
        u_headers = {"Authorization": f"Bearer {r_user.json()['token']}"}

        ch = client.post("/api/channels", data={"name": f"TestCh {suf}"}, headers=u_headers)
        assert ch.status_code == 200
        cid = ch.json()["channel"]["id"]
        upd = client.patch(f"/api/channels/{cid}", json={"name": f"Updated {suf}"}, headers=u_headers)
        assert upd.status_code == 200
        assert upd.json()["channel"]["name"] == f"Updated {suf}"

