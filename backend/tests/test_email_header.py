"""Every email gets the logo header: an image only, never a link."""
from backend.app.core.config import settings
from backend.app.services import email


def test_header_has_logo_image_and_no_link(monkeypatch):
    monkeypatch.setattr(settings, "FRONTEND_URL", "https://arcflow.example/")
    html = email._with_header("<p>Your code is 123 456</p>")
    assert '<img src="https://arcflow.example/logo192.png"' in html
    assert "<a " not in html and "href" not in html
    assert html.endswith("<p>Your code is 123 456</p>")


def test_no_header_for_local_development(monkeypatch):
    monkeypatch.setattr(settings, "FRONTEND_URL", "http://localhost:3000")
    assert email._with_header("<p>x</p>") == "<p>x</p>"
