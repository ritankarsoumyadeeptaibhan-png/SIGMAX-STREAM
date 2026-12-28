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


def test_signup_validation_and_login_after_signup():
    import uuid

    with TestClient(app) as client:
        suf = uuid.uuid4().hex[:6]

        # Friendly string detail on validation failures (never raw Pydantic array)
        bad_email = client.post(
            "/api/auth/register",
            json={
                "display_name": "Bad Email User",
                "username": f"bademail_{suf}",
                "email": "not-an-email",
                "password": "password123",
            },
        )
        assert bad_email.status_code == 400
        assert isinstance(bad_email.json()["detail"], str)

        bad_pw = client.post(
            "/api/auth/register",
            json={
                "display_name": "Short PW",
                "username": f"shortpw_{suf}",
                "email": f"shortpw_{suf}@sigrcmax.os",
                "password": "12",
            },
        )
        assert bad_pw.status_code == 400
        assert isinstance(bad_pw.json()["detail"], str)

        # Verified Creator code auto-verifies first channel
        vc = client.post(
            "/api/auth/register",
            json={
                "display_name": "Verified Star",
                "username": f"vstar_{suf}",
                "email": f"vstar_{suf}@sigrcmax.os",
                "password": "mypassword99",
                "role_code": "SIG-CRE-VERIFIED-RC",
            },
        )
        assert vc.status_code == 200
        vc_headers = {"Authorization": f"Bearer {vc.json()['token']}"}
        vc_ch = client.post("/api/channels", data={"name": f"VerifiedCh {suf}"}, headers=vc_headers)
        assert vc_ch.status_code == 200
        assert vc_ch.json()["channel"]["verified"] == 1

        # Subsequent login works using the registered username or email
        relogin = client.post(
            "/api/auth/login",
            json={"identifier": f"vstar_{suf}", "password": "mypassword99"},
        )
        assert relogin.status_code == 200
        assert relogin.json()["user"]["username"] == f"vstar_{suf}"

        # Duplicate username returns clean 400 string error
        dup = client.post(
            "/api/auth/register",
            json={
                "display_name": "Dup User",
                "username": f"vstar_{suf}",
                "email": f"other_{suf}@sigrcmax.os",
                "password": "mypassword99",
            },
        )
        assert dup.status_code == 400
        assert "already taken" in dup.json()["detail"].lower()

        # Admin code grants admin role
        adm = client.post(
            "/api/auth/register",
            json={
                "display_name": "Admin One",
                "username": f"adm_{suf}",
                "email": f"adm_{suf}@sigrcmax.os",
                "password": "adminpassword123",
                "role_code": "SIG-ADM-CORE-2026-RC",
            },
        )
        assert adm.status_code == 200
        assert adm.json()["user"]["role"] == "admin"

        # Clear watch history endpoint & v5.0 health check
        clr = client.delete("/api/library/history", headers=vc_headers)
        assert clr.status_code == 200
        assert clr.json()["ok"] is True

        h = client.get("/api/health")
        assert h.status_code == 200
        assert h.json()["version"] == "5.0.0"


