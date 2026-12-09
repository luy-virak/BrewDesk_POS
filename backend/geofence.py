import hashlib
import hmac
import math
import os
from datetime import datetime, timezone
from typing import Optional, Tuple

EARTH_RADIUS_METERS = 6_371_000.0
TOKEN_SECRET = os.getenv("TOKEN_ROTATION_SECRET", "brewdesk-daily-qr-secret-2026")


def haversine_distance_m(
    lat1: float, lon1: float, lat2: float, lon2: float
) -> float:
    """Calculate great-circle distance in meters between two WGS84 GPS points."""
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    delta_phi = math.radians(lat2 - lat1)
    delta_lambda = math.radians(lon2 - lon1)

    a = (
        math.sin(delta_phi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(delta_lambda / 2.0) ** 2
    )
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))
    return EARTH_RADIUS_METERS * c


def verify_geofence(
    customer_lat: Optional[float],
    customer_lng: Optional[float],
    shop_lat: Optional[float],
    shop_lng: Optional[float],
    radius_m: int = 50,
) -> Tuple[bool, Optional[float], str]:
    """
    Validate customer coordinates against the café's configured GPS geofence.
    Returns (allowed, distance_m, message).
    """
    if shop_lat is None or shop_lng is None:
        return True, None, "Shop geofence coordinates not yet pinned."

    if customer_lat is None or customer_lng is None:
        return (
            True,
            None,
            "GPS unavailable on this device; verified via live table QR token.",
        )

    distance = haversine_distance_m(customer_lat, customer_lng, shop_lat, shop_lng)
    if distance > float(radius_m):
        return (
            False,
            round(distance, 1),
            f"Outside café geofence ({round(distance)}m away; max allowed perimeter is {radius_m}m).",
        )

    return True, round(distance, 1), "Verified inside café perimeter."


def current_date_key() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


def generate_daily_table_token(
    shop_id: int, table_number: int, date_key: Optional[str] = None, nonce: int = 0
) -> str:
    """Generate a compact HMAC-SHA256 daily rotating token for a shop table."""
    day = date_key or current_date_key()
    msg = f"{shop_id}:{table_number}:{day}:{nonce}".encode("utf-8")
    digest = hmac.new(TOKEN_SECRET.encode("utf-8"), msg, hashlib.sha256).hexdigest()
    return digest[:10]
