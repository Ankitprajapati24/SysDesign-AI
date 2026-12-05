"""Signup-time check that an email address can really receive mail.

Two checks, both silent for real users:
1. Disposable-domain blocklist: temporary inbox sites (mailinator, ...).
2. Deliverability (MX record check): the domain exists and accepts mail.
   A DNS timeout is let through, so a slow DNS server never blocks a signup.

This is a filter, not proof: only the emailed code proves someone owns the
address (see email_verification.py).
"""
from email_validator import EmailNotValidError, validate_email
from fastapi import HTTPException

from backend.app.core.config import settings

# The most common temporary-email services. Not exhaustive; for a full list,
# swap in the `disposable-email-domains` package (~3,000 domains).
DISPOSABLE_DOMAINS = frozenset({
    "mailinator.com", "guerrillamail.com", "guerrillamail.net", "guerrillamail.org", "sharklasers.com",
    "grr.la", "guerrillamailblock.com", "10minutemail.com", "10minutemail.net", "temp-mail.org",
    "tempmail.com", "tempmail.net", "tempmailo.com", "tempr.email", "tempail.com", "temp-mail.io",
    "throwawaymail.com", "yopmail.com", "yopmail.net", "yopmail.fr", "getnada.com", "nada.email",
    "trashmail.com", "trashmail.net", "trashmail.de", "maildrop.cc", "dispostable.com", "fakeinbox.com",
    "mailnesia.com", "mintemail.com", "mohmal.com", "emailondeck.com", "spamgourmet.com", "mytemp.email",
    "mailcatch.com", "getairmail.com", "inboxkitten.com", "burnermail.io", "33mail.com", "spambox.us",
    "moakt.com", "tmail.ws", "tmpmail.org", "tmpmail.net", "emailfake.com", "fakemail.net",
    "discard.email", "mailpoof.com", "dropmail.me", "1secmail.com", "1secmail.net", "1secmail.org",
    "minuteinbox.com", "luxusmail.org", "byom.de", "harakirimail.com", "mail.tm", "mailsac.com",
    "anonaddy.me", "spam4.me", "wegwerfmail.de", "einrot.com", "jetable.org", "mailexpire.com",
    "tempinbox.com", "trbvm.com", "cuvox.de", "dayrep.com", "armyspy.com", "fleckens.hu", "gustr.com",
    "jourrapide.com", "rhyta.com", "superrito.com", "teleworm.us", "zetmail.com", "vomoto.com",
})

NOT_REAL = "Please use a real email address you can receive mail at."


def check_real_email(email: str) -> None:
    """Raises 400 if the address can't receive mail. Call before creating an account."""
    domain = email.rsplit("@", 1)[-1].strip().lower()
    if domain in DISPOSABLE_DOMAINS or any(domain.endswith("." + d) for d in DISPOSABLE_DOMAINS):
        raise HTTPException(status_code=400, detail="Temporary email addresses aren't allowed. " + NOT_REAL)
    if not settings.EMAIL_DOMAIN_CHECK:
        return
    try:
        validate_email(email, check_deliverability=True, timeout=3)
    except EmailNotValidError as e:
        raise HTTPException(status_code=400, detail=f"{e} {NOT_REAL}")
