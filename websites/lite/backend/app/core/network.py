"""Facts about where a request came from, for the public link (docs/run-on-phone.md, Section 3b).

Two kinds of public link reach the API from this computer (127.0.0.1):
- a Cloudflare tunnel (cloudflared): Cloudflare puts the visitor's address in CF-Connecting-IP
  and refuses a request that already carries one;
- Tailscale Funnel (fixed address, added 2026-11-29): Tailscale marks the request with
  Tailscale-Funnel-Request.
Both services also write X-Forwarded-For (measured 2026-11-29: Tailscale replaces a visitor's
copy, Cloudflare appends the visitor's address to it), which a browser on this computer never
sends. So a request carrying any of these headers counts as coming from the internet; the
X-Forwarded-For check holds even if Funnel's marker were missing. A device on the Wi-Fi that
adds one of them only makes the API stricter with itself.

Uvicorn (proxy_headers, on by default) trusts X-Forwarded-For from 127.0.0.1 and replaces the
connection's address with its last entry, the one the service wrote itself. request.client is
therefore already the visitor's address on either link (measured 2026-11-29), and the original
127.0.0.1 is no longer visible here.
"""

from fastapi import Request

CLOUDFLARE_CLIENT_HEADER = "cf-connecting-ip"
FUNNEL_HEADER = "tailscale-funnel-request"
FORWARDED_HEADER = "x-forwarded-for"
LOOPBACK = ("127.0.0.1", "::1")


def came_through_tunnel(request: Request) -> bool:
    """True for a request from the public link (either kind)."""
    headers = request.headers
    return CLOUDFLARE_CLIENT_HEADER in headers or FUNNEL_HEADER in headers or FORWARDED_HEADER in headers


def client_address(request: Request) -> str:
    """The visitor's address, for rate limits: never a header a visitor chose. Uvicorn has already
    put the tunnel's X-Forwarded-For entry here; the fallback does the same when it did not."""
    host = request.client.host if request.client else "unknown"
    forwarded = request.headers.get(FORWARDED_HEADER)
    if forwarded and host in LOOPBACK:
        return forwarded.split(",")[-1].strip()
    return host


def public_origin(request: Request, configured: str) -> str:
    """The address a link in an email should use. Through the Cloudflare quick tunnel it is the
    link's own address, trusted only when the request really came from cloudflared on this
    computer and names a trycloudflare.com host (Cloudflare routes by that name, so a visitor
    cannot change it). Otherwise the configured PUBLIC_URL, which is the Funnel address when
    the link is Tailscale's: a Host header from anywhere else could be forged to send someone a
    link to another site."""
    host = request.headers.get("host", "")
    local = request.client is not None and request.client.host in LOOPBACK
    if CLOUDFLARE_CLIENT_HEADER in request.headers and local and host.endswith(".trycloudflare.com"):
        return f"https://{host}"
    return configured.rstrip("/")


def is_https(request: Request) -> bool:
    """True when the browser used HTTPS, also behind either link (both forward plain HTTP)."""
    return request.url.scheme == "https" or request.headers.get("x-forwarded-proto") == "https"
