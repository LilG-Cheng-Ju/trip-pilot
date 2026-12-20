"""Unit tests for the SSRF-safe cloud link title resolver."""

import asyncio
import socket
from collections.abc import AsyncIterator
from unittest.mock import patch

import httpx
import pytest
from httpx import AsyncClient

from app.api.v1.links import _extract_html_title, fetch_cloud_link_title
from app.core.constants import LINK_HTML_MAX_BYTES


class _TrackingByteStream(httpx.AsyncByteStream):
    """Async byte stream recording how many chunks the caller consumed."""

    def __init__(self, chunks: list[bytes]) -> None:
        self._chunks = chunks
        self.chunks_read = 0

    async def __aiter__(self) -> AsyncIterator[bytes]:
        for chunk in self._chunks:
            self.chunks_read += 1
            yield chunk


def test_extract_html_title_strips_google_drive_suffix() -> None:
    """Google Drive og:title and <title> tags should cleanly yield the filename."""
    html_doc = (
        '<html><head><meta property="og:title" '
        'content="釜山機票_BR169.pdf - Google Drive"></head></html>'
    )
    assert _extract_html_title(html_doc) == "釜山機票_BR169.pdf"

    fallback_doc = (
        "<html><head><title>Hotel_Voucher.pdf - Google Docs</title></head></html>"
    )
    assert _extract_html_title(fallback_doc) == "Hotel_Voucher.pdf"


@pytest.mark.asyncio
async def test_resolve_link_title_requires_auth_and_rejects_ssrf(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    """Endpoint must require auth and reject non-whitelisted/metadata hosts."""
    unauth = await api_client.post(
        "/api/v1/links/resolve-title",
        json={"url": "https://drive.google.com/file/d/abc/view"},
    )
    assert unauth.status_code == 401

    res = await api_client.post(
        "/api/v1/links/resolve-title",
        headers=dev_headers,
        json={"url": "http://169.254.169.254/latest/meta-data/"},
    )
    assert res.status_code == 400


@pytest.mark.asyncio
async def test_resolve_link_title_blocks_unsafe_redirect_hops(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    """Whitelisted links redirecting to private or external hosts abort cleanly."""
    initial_url = "https://drive.google.com/file/d/123"
    loop = asyncio.get_running_loop()

    async def _fake_getaddrinfo(
        host: str, *_args: object, **_kwargs: object
    ) -> list[tuple[object, ...]]:
        resolved_ip = (
            "10.0.0.8" if host == "rebind.notion.site" else "142.250.185.14"
        )
        return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", (resolved_ip, 0))]

    blocked_targets = (
        "http://127.0.0.1/admin",
        "http://169.254.169.254/latest/meta-data/",
        "https://rebind.notion.site/private-page",
        "https://evil.example/doc",
    )

    for redirect_target in blocked_targets:
        requested_urls: list[str] = []

        def _handler(
            request: httpx.Request,
            target: str = redirect_target,
            seen: list[str] = requested_urls,
        ) -> httpx.Response:
            seen.append(str(request.url))
            if str(request.url) == initial_url:
                return httpx.Response(302, headers={"location": target})
            raise AssertionError(f"Unsafe redirect hop was requested: {request.url}")

        async with httpx.AsyncClient(
            transport=httpx.MockTransport(_handler)
        ) as mock_http:
            with (
                patch(
                    "app.api.v1.links.get_shared_http_client",
                    return_value=mock_http,
                ),
                patch.object(loop, "getaddrinfo", side_effect=_fake_getaddrinfo),
            ):
                assert await fetch_cloud_link_title(initial_url) is None
                requested_urls.clear()
                resp = await api_client.post(
                    "/api/v1/links/resolve-title",
                    headers=dev_headers,
                    json={"url": initial_url},
                )

        assert resp.status_code == 200
        assert resp.json() == {"title": None}
        assert requested_urls == [initial_url]


@pytest.mark.asyncio
async def test_resolve_link_title_skips_non_html_and_caps_oversized_streams(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    """Non-HTML content is skipped and HTML streaming halts at LINK_HTML_MAX_BYTES."""
    pdf_url = "https://drive.google.com/file/d/pdf-doc"
    early_title_url = "https://drive.google.com/file/d/early-title"
    late_title_url = "https://drive.google.com/file/d/late-title"

    pdf_stream = _TrackingByteStream([b"%PDF-1.7 <title>Ignored PDF</title>"])
    early_stream = _TrackingByteStream(
        [
            b"<html><head><title>JR_Pass_Voucher.pdf - Google Drive</title></head>"
            + b"a" * 20_000,
            b"b" * 20_000,
            b"c" * 20_000,
            b"d" * 20_000,
        ]
    )
    late_stream = _TrackingByteStream(
        [
            b"<html><head>" + b"x" * 20_000,
            b"y" * 20_000,
            b"<title>Title Past Cap - Google Drive</title></head></html>",
        ]
    )
    assert LINK_HTML_MAX_BYTES == 32_768

    async def _fake_getaddrinfo(
        *_args: object, **_kwargs: object
    ) -> list[tuple[object, ...]]:
        return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("142.250.185.14", 0))]

    def _handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if url == pdf_url:
            return httpx.Response(
                200,
                headers={"content-type": "application/pdf"},
                stream=pdf_stream,
            )
        if url == early_title_url:
            return httpx.Response(
                200,
                headers={"content-type": "text/html; charset=utf-8"},
                stream=early_stream,
            )
        if url == late_title_url:
            return httpx.Response(
                200,
                headers={"content-type": "text/html; charset=utf-8"},
                stream=late_stream,
            )
        raise AssertionError(f"Unexpected request URL: {url}")

    loop = asyncio.get_running_loop()
    async with httpx.AsyncClient(
        transport=httpx.MockTransport(_handler)
    ) as mock_http:
        with (
            patch(
                "app.api.v1.links.get_shared_http_client",
                return_value=mock_http,
            ),
            patch.object(loop, "getaddrinfo", side_effect=_fake_getaddrinfo),
        ):
            pdf_resp = await api_client.post(
                "/api/v1/links/resolve-title",
                headers=dev_headers,
                json={"url": pdf_url},
            )
            early_resp = await api_client.post(
                "/api/v1/links/resolve-title",
                headers=dev_headers,
                json={"url": early_title_url},
            )
            late_resp = await api_client.post(
                "/api/v1/links/resolve-title",
                headers=dev_headers,
                json={"url": late_title_url},
            )

    assert pdf_resp.status_code == 200
    assert pdf_resp.json() == {"title": None}
    assert pdf_stream.chunks_read == 0

    assert early_resp.status_code == 200
    assert early_resp.json() == {"title": "JR_Pass_Voucher.pdf"}
    assert early_stream.chunks_read == 2

    assert late_resp.status_code == 200
    assert late_resp.json() == {"title": None}
    assert late_stream.chunks_read == 2
