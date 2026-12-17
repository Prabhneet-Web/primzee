"""Two-step sign-in for staff: 6-digit codes from an authenticator app (RFC 6238 TOTP: HMAC-SHA1, 30 seconds),
plus single-use recovery codes. Standard library only; no SMS or email involved."""

import base64
import hashlib
import hmac
import secrets
import struct
import time
from urllib.parse import quote

STEP = 30


def new_secret() -> str:
    return base64.b32encode(secrets.token_bytes(20)).decode()


def _code(secret: str, step: int) -> str:
    mac = hmac.new(base64.b32decode(secret), struct.pack(">Q", step), hashlib.sha1).digest()
    offset = mac[-1] & 0x0F
    return f"{(struct.unpack('>I', mac[offset : offset + 4])[0] & 0x7FFFFFFF) % 1_000_000:06d}"


def matching_step(secret: str, code: str, after: int | None, now: float | None = None) -> int | None:
    """The 30-second step `code` belongs to (now, or one either side for clock drift), if it's later than `after`:
    a code already used can't be used again."""
    from identity.services import latin_digits

    code = latin_digits(code.strip())  # an Arabic keyboard types ١٢٣٤٥٦
    if not (code.isascii() and code.isdigit()):
        return None  # compare_digest refuses other characters with a crash
    current = int((now if now is not None else time.time()) // STEP)
    for step in (current - 1, current, current + 1):
        if (after is None or step > after) and hmac.compare_digest(_code(secret, step), code):
            return step
    return None


def setup_uri(secret: str, account: str) -> str:
    """What the authenticator app scans (as a QR code)."""
    return f"otpauth://totp/{quote('PRIMZEE Admin:' + account)}?secret={secret}&issuer=PRIMZEE%20Admin"


def recovery_codes() -> list[str]:
    """Ten codes like 'k3f9-2m7q', each good once, for when the phone is lost."""
    alphabet = "abcdefghjkmnpqrstuvwxyz23456789"
    return ["-".join("".join(secrets.choice(alphabet) for _ in range(4)) for _ in range(2)) for _ in range(10)]


def hashed(code: str) -> str:
    return hashlib.sha256(code.strip().lower().encode()).hexdigest()
