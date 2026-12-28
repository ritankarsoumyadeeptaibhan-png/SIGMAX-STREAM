import os
import shutil
import tempfile
import uuid

from fastapi.testclient import TestClient


def _fresh_client():
    tmp = tempfile.mkdtemp(prefix="sigmax_test_")
    os.environ["SIGMAX_DATA_DIR"] = tmp
    os.environ["SIGMAX_DB_PATH"] = os.path.join(tmp, "sigmax_stream.db")
    import importlib
    import app.database as db
    import app.auth as auth
    import app.helpers as helpers
    import app.seed as seed
    import app.main as main_mod

    importlib.reload(db)
    importlib.reload(auth)
    importlib.reload(helpers)
    importlib.reload(seed)
    importlib.reload(main_mod)
    return main_mod.app, tmp


def test_clean_empty_start_and_full_lifecycle():
    app, tmp = _fresh_client()
    try:
        with TestClient(app) as client:
            # Health & brand
            h = client.get("/api/health")
            assert h.status_code == 200
            assert h.json() == {"status": "ok", "app": "SIGMAX Stream", "version": "5.0.0"}

            home = client.get("/")
            assert home.status_code == 200
            assert "SIGMAX Stream" in home.text

            # Zero preloaded data
            assert client.get("/api/videos").json()["videos"] == []
            assert client.get("/api/channels").json()["channels"] == []
            assert client.get("/api/communities").json()["communities"] == []

            # One-click switching permanently blocked
            assert client.post("/api/auth/demo-switch", json={"user_id": "user_head"}).status_code == 403

            suf = uuid.uuid4().hex[:6]

            # Validation errors return clean string detail
            bad_email = client.post(
                "/api/auth/register",
                json={"display_name": "Bad", "username": f"bad_{suf}", "email": "not-email", "password": "password123"},
            )
            assert bad_email.status_code == 400
            assert isinstance(bad_email.json()["detail"], str)

            # Creator master key grants head_admin
            r_head = client.post(
                "/api/auth/register",
                json={
                    "display_name": "Ritankar Chakraborty",
                    "username": f"ritankar_{suf}",
                    "email": f"ritankar_{suf}@sigmax.stream",
                    "password": "PLX-TAIQ-BLZ-DA-LD-SV-KM.RC",
                },
            )
            assert r_head.status_code == 200
            assert r_head.json()["user"]["role"] == "head_admin"
            head_headers = {"Authorization": f"Bearer {r_head.json()['token']}"}

            # Verified creator auto-verifies first channel
            r_vc = client.post(
                "/api/auth/register",
                json={
                    "display_name": "Verified Creator",
                    "username": f"vc_{suf}",
                    "email": f"vc_{suf}@sigmax.stream",
                    "password": "password123",
                    "role_code": "SIG-CRE-VERIFIED-RC",
                },
            )
            assert r_vc.status_code == 200
            vc_headers = {"Authorization": f"Bearer {r_vc.json()['token']}"}
            vc_ch = client.post("/api/channels", data={"name": f"Star {suf}"}, headers=vc_headers)
            assert vc_ch.status_code == 200
            assert vc_ch.json()["channel"]["verified"] == 1
            cid = vc_ch.json()["channel"]["id"]

            # Channel edit works
            upd = client.patch(f"/api/channels/{cid}", json={"name": f"Star Pro {suf}"}, headers=vc_headers)
            assert upd.status_code == 200
            assert upd.json()["channel"]["name"] == f"Star Pro {suf}"

            # Moderator & Admin codes work
            r_mod = client.post(
                "/api/auth/register",
                json={
                    "display_name": "Guard Mod",
                    "username": f"mod_{suf}",
                    "email": f"mod_{suf}@sigmax.stream",
                    "password": "password123",
                    "role_code": "SIG-MOD-GUARD-2026-RC",
                },
            )
            assert r_mod.status_code == 200
            assert r_mod.json()["user"]["role"] == "moderator"

            # Admin team & moderation queue accessible to head_admin
            team = client.get("/api/admin/team", headers=head_headers)
            assert team.status_code == 200
            assert len(team.json()["users"]) == 3

            q = client.get("/api/moderation/queue", headers=head_headers)
            assert q.status_code == 200
            assert q.json()["videos"] == []

            # Clear watch history endpoint works
            clr = client.delete("/api/library/history", headers=vc_headers)
            assert clr.status_code == 200
            assert clr.json()["ok"] is True
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
