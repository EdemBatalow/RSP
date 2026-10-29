"""HTTP-адаптер NASA POWER; при недоступности сервис выберет внутреннюю модель."""

import logging
import math

import httpx

logger = logging.getLogger(__name__)
MONTH_KEYS = ("JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC")


class NasaPowerProvider:
    def __init__(self, url: str, timeout: float) -> None:
        self.url = url
        self.timeout = timeout

    def fetch(self, latitude: float, longitude: float) -> list[float] | None:
        params = {
            "parameters": "ALLSKY_SFC_SW_DWN", "community": "RE",
            "latitude": str(latitude), "longitude": str(longitude), "format": "JSON",
        }
        try:
            response = httpx.get(self.url, params=params, timeout=self.timeout)
            response.raise_for_status()
            parameter = response.json()["properties"]["parameter"]["ALLSKY_SFC_SW_DWN"]
            values = [float(parameter[key]) for key in MONTH_KEYS]
        except (httpx.HTTPError, KeyError, ValueError, TypeError):
            logger.info("NASA POWER недоступен, используется модельная инсоляция")
            return None
        if any(not math.isfinite(value) or value <= 0 or value > 12 for value in values):
            return None
        return values
