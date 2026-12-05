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


def send_password_reset(to: str, code: str) -> bool:
    """Sends a typed code, not a link: there is nothing for click tracking to
    rewrite, and the user can read it on one device and type it on another."""
    minutes = settings.PASSWORD_RESET_MINUTES
    if not email_configured():
        # Local development: make the flow testable without an email account.
        logger.warning("Password reset code for %s (email not configured): %s", to, code)
        return True
    spaced = f"{code[:3]} {code[3:]}"
    html = f"""<div style="font-family:Arial,sans-serif;font-size:15px;color:#222">
<p>Someone (hopefully you) asked to reset your ArcFlow password. Your reset code is:</p>
<p style="font-size:30px;font-weight:700;letter-spacing:6px;font-family:'Courier New',monospace;margin:18px 0">{spaced}</p>
<p>Enter it on the ArcFlow reset page. It expires in {minutes} minutes and works once.</p>
<p style="color:#777">If you did not ask for this, ignore this email. Your password stays the same. Never share this code.</p>
</div>"""
    text = (f"Your ArcFlow password reset code is {spaced}.\n"
            f"It expires in {minutes} minutes and works once.\n"
            "If you did not ask for this, ignore this email. Never share this code.")
    return send_email(to, f"Your ArcFlow reset code: {spaced}", html, text)


def send_verification_code(to: str, code: str) -> bool:
    if not email_configured():
        logger.warning("Email verification code for %s (email not configured): %s", to, code)
        return True
    spaced = f"{code[:3]} {code[3:]}"
    html = f"""<div style="font-family:Arial,sans-serif;font-size:15px;color:#222">
<p>Please confirm this is your email address for ArcFlow. Your code is:</p>
<p style="font-size:30px;font-weight:700;letter-spacing:6px;font-family:'Courier New',monospace;margin:18px 0">{spaced}</p>
<p>Enter it in ArcFlow. It expires in 10 minutes.</p>
<p style="color:#777">If you did not create an ArcFlow account, ignore this email.</p>
</div>"""
    text = (f"Your ArcFlow email verification code is {spaced}.\n"
            "It expires in 10 minutes. If you did not create an ArcFlow account, ignore this email.")
    return send_email(to, f"Verify your email for ArcFlow: {spaced}", html, text)
