"""Recognising the public link (Cloudflare quick tunnel or Tailscale Funnel) and its visitors.

The header facts below were measured through both services on 2026-11-29 (docs/security.md).
Uvicorn, which runs the API, replaces a 127.0.0.1 peer with the last X-Forwarded-For entry, so
behind it request.client is already the visitor; requests are built here both ways.
"""

from starlette.requests import Request

from app.core.network import came_through_tunnel, client_address, is_https, public_origin
from tests.conftest import ADMIN_EMAIL, DEMO_PASSWORD

LOGIN = "/api/v1/auth/login"
FUNNEL = {"Tailscale-Funnel-Request": "?1", "X-Forwarded-For": "198.51.100.4"}


def request_from(peer: str, **headers: str) -> Request:
    raw = [(name.replace("_", "-").lower().encode(), value.encode()) for name, value in headers.items()]
    return Request({"type": "http", "path": "/", "headers": raw, "client": (peer, 5000)})


def test_either_link_counts_as_the_internet():
    assert came_through_tunnel(request_from("127.0.0.1", cf_connecting_ip="203.0.113.7"))
    assert came_through_tunnel(request_from("127.0.0.1", tailscale_funnel_request="?1"))
    assert not came_through_tunnel(request_from("127.0.0.1"))
    assert not came_through_tunnel(request_from("192.168.1.20"))


def test_a_forwarded_request_counts_even_without_a_marker():
    # Both services write X-Forwarded-For; a browser on this computer never sends it. Behind
    # uvicorn the peer is already the visitor's address, not 127.0.0.1.
    assert came_through_tunnel(request_from("198.51.100.4", x_forwarded_for="198.51.100.4"))
    assert came_through_tunnel(request_from("127.0.0.1", x_forwarded_for="198.51.100.4"))


def test_a_funnel_visitor_is_limited_by_the_address_tailscale_wrote():
    behind_uvicorn = request_from(
        "198.51.100.4", tailscale_funnel_request="?1", x_forwarded_for="198.51.100.4"
    )
    assert client_address(behind_uvicorn) == "198.51.100.4"
    # A Cloudflare header a Funnel visitor added does not choose their limit.
    forged = request_from(
        "127.0.0.1", tailscale_funnel_request="?1", x_forwarded_for="198.51.100.4", cf_connecting_ip="1.2.3.4"
    )
    assert client_address(forged) == "198.51.100.4"


def test_cloudflare_appends_the_real_address_after_a_forged_list():
    # A Cloudflare visitor may add a Funnel marker and their own X-Forwarded-For; Cloudflare
    # appends the address it saw, so the last entry is still the visitor's.
    request = request_from(
        "127.0.0.1",
        cf_connecting_ip="203.0.113.7",
        tailscale_funnel_request="?1",
        x_forwarded_for="6.6.6.6,203.0.113.7",
    )
    assert client_address(request) == "203.0.113.7"


def test_a_forwarded_address_from_the_wifi_is_ignored():
    from_wifi = request_from("192.168.1.20", tailscale_funnel_request="?1", x_forwarded_for="6.6.6.6")
    assert client_address(from_wifi) == "192.168.1.20"
    assert client_address(request_from("127.0.0.1")) == "127.0.0.1"


def test_a_funnel_request_uses_the_configured_public_url_for_links():
    funnel = request_from("127.0.0.1", host="evil.ts.net", tailscale_funnel_request="?1")
    assert public_origin(funnel, "https://mawjood.example.ts.net/") == "https://mawjood.example.ts.net"


def test_the_funnel_forwards_https():
    assert is_https(request_from("127.0.0.1", tailscale_funnel_request="?1", x_forwarded_proto="https"))


def test_through_funnel_the_admin_needs_a_private_password(client):
    admin = client.post(LOGIN, json={"email": ADMIN_EMAIL, "password": DEMO_PASSWORD}, headers=FUNNEL)
    assert (admin.status_code, admin.json()["error"]["code"]) == (403, "ADMIN_DEMO_PASSWORD")
    # A forwarded request without Funnel's marker is blocked the same way.
    forwarded = {"X-Forwarded-For": "198.51.100.4"}
    admin = client.post(LOGIN, json={"email": ADMIN_EMAIL, "password": DEMO_PASSWORD}, headers=forwarded)
    assert admin.status_code == 403
    # On this computer, without any forwarding header, the admin still signs in with it.
    assert client.post(LOGIN, json={"email": ADMIN_EMAIL, "password": DEMO_PASSWORD}).status_code == 200
