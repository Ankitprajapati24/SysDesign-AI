"""Transactional email through Brevo's HTTP API (no extra dependency)."""
import json
import logging
import urllib.error
import urllib.request

from backend.app.core.config import settings

logger = logging.getLogger("designdoc")
BREVO_URL = "https://api.brevo.com/v3/smtp/email"


def email_configured() -> bool:
    return bool(settings.BREVO_API_KEY and settings.EMAIL_FROM)


def send_email(to: str, subject: str, html: str, text: str) -> bool:
    if not email_configured():
        logger.warning("Email not configured (BREVO_API_KEY / EMAIL_FROM); not sending '%s'", subject)
        return False
    body = json.dumps({
        "sender": {"email": settings.EMAIL_FROM, "name": settings.EMAIL_FROM_NAME},
        "to": [{"email": to}],
        "subject": subject,
        "htmlContent": html,
        "textContent": text,
    }).encode()
    req = urllib.request.Request(BREVO_URL, data=body, method="POST", headers={
        "api-key": settings.BREVO_API_KEY,
        "content-type": "application/json",
        "accept": "application/json",
    })
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            return 200 <= resp.status < 300
    except urllib.error.HTTPError as e:
        logger.error("Brevo rejected email: %s %s", e.code, e.read()[:300])
    except Exception as e:  # network errors must never break the request
        logger.error("Sending email failed: %s", e)
    return False


def send_password_reset(to: str, link: str) -> None:
    minutes = settings.PASSWORD_RESET_MINUTES
    if not email_configured():
        # Local development: make the flow testable without an email account.
        logger.warning("Password reset link for %s (email not configured): %s", to, link)
        return
    html = f"""<div style="font-family:Arial,sans-serif;font-size:15px;color:#222">
<p>Someone (hopefully you) asked to reset your ArcFlow password.</p>
<p><a href="{link}" style="background:#ff5b24;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none">Reset password</a></p>
<p>This link works once and expires in {minutes} minutes.</p>
<p style="color:#777">If you did not ask for this, ignore this email. Your password stays the same.</p>
</div>"""
    text = f"Reset your ArcFlow password: {link}\nThe link works once and expires in {minutes} minutes.\nIf you did not ask for this, ignore this email."
    send_email(to, "Reset your ArcFlow password", html, text)
