"""Тестовый секрет позволяет запускать тесты без локального файла .env."""

import os


os.environ.setdefault("JWT_SECRET", "pytest-only-secret-not-for-deployment-32-characters")
