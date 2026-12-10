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


def _with_header(html: str) -> str:
    """Adds the logo above every email. It is an image, not a link, so Brevo's
    click tracking (which broke links before) does not touch it. Mail apps that
    block images show the alt text instead."""
    site = (settings.FRONTEND_URL or "").rstrip("/")
    if not site.startswith("https://"):
        return html  # local development: the image would not load anywhere
    return (f'<div style="font-family:Arial,sans-serif;margin:0 0 18px">'
            f'<img src="{site}/logo192.png" width="36" height="36" alt="ArcFlow" '
            f'style="vertical-align:middle;border-radius:9px;border:0">'
            f'<span style="font-size:17px;font-weight:bold;color:#16181d;vertical-align:middle;margin-left:10px">ArcFlow</span>'
            f'</div>{html}')


def send_email(to: str, subject: str, html: str, text: str) -> bool:
    html = _with_header(html)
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


def _feedback_email(to: str, subject: str, intro: str, body: str, outro: str) -> bool:
    import html as _html
    if not email_configured():
        logger.warning("Feedback email to %s (email not configured): %s | %s", to, subject, body[:200])
        return True
    safe = _html.escape(body).replace("\n", "<br>")
    html = f"""<div style="font-family:Arial,sans-serif;font-size:15px;color:#222">
<p>{_html.escape(intro)}</p>
<div style="border-left:3px solid #cc2900;padding:8px 14px;margin:14px 0;background:#fafafa">{safe}</div>
<p>{_html.escape(outro)}</p>
<p style="color:#777">Thanks for helping us improve ArcFlow.</p>
</div>"""
    text = f"{intro}\n\n{body}\n\n{outro}\n\nThanks for helping us improve ArcFlow."
    return send_email(to, subject, html, text)


def send_admin_alert(subject: str, lines: list) -> bool:
    """Tell the owner (ADMIN_NOTIFY_EMAIL) about a new report or a failed generation.
    No links (Brevo's click tracking breaks them): the email says where to look."""
    import html as _html
    to = settings.ADMIN_NOTIFY_EMAIL
    if not to:
        return False
    text = "\n".join(lines) + "\n\nOpen ArcFlow → Admin Panel → Feedback & errors to see it."
    if not email_configured():
        logger.warning("Admin alert (email not configured): %s | %s", subject, text[:300])
        return True
    rows = "".join(f"<p style='margin:4px 0'>{_html.escape(l)}</p>" for l in lines)
    html = f"""<div style="font-family:Arial,sans-serif;font-size:15px;color:#222">
<div style="border-left:3px solid #cc2900;padding:8px 14px;margin:0 0 14px;background:#fafafa">{rows}</div>
<p style="color:#555">Open ArcFlow → Admin Panel → Feedback &amp; errors to see it.</p>
</div>"""
    return send_email(to, subject, html, text)


# Plain-text instructions instead of links: Brevo's click tracking breaks links.
def send_feedback_reply(to: str, report_id: int, body: str) -> bool:
    return _feedback_email(
        to, f"Reply to your ArcFlow report #{report_id}",
        f"The ArcFlow team replied to your report #{report_id}:", body,
        "To answer, open ArcFlow → Settings → My reports.")


def send_feedback_fixed(to: str, report_id: int, summary: str) -> bool:
    return _feedback_email(
        to, f"Fixed: your ArcFlow report #{report_id}",
        f"Good news! The problem you reported (#{report_id}) has been fixed:", summary or "(no description)",
        "Please let us know if it works for you now: open ArcFlow → Settings → My reports and tap 👍 or 👎.")
