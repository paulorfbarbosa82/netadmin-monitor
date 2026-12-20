"""
Reversible encryption for secrets that must be sent to devices (e.g. SNMP communities).
Fernet key is derived from APP_SECRET_KEY: rotating that key makes stored secrets unreadable.
"""
import base64

from cryptography.fernet import Fernet, InvalidToken
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

from app.core.config import settings


def _fernet() -> Fernet:
    key = HKDF(algorithm=hashes.SHA256(), length=32, salt=b"netadmin-monitor/secrets/v1",
               info=b"fernet").derive(settings.APP_SECRET_KEY.encode())
    return Fernet(base64.urlsafe_b64encode(key))


def encrypt_secret(plain: str) -> str:
    return _fernet().encrypt(plain.encode()).decode()


def decrypt_secret(token: str) -> str:
    try:
        return _fernet().decrypt(token.encode()).decode()
    except InvalidToken as exc:
        raise ValueError("Não foi possível descriptografar (APP_SECRET_KEY mudou?)") from exc
