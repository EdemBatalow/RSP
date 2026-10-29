"""Тестовый секрет позволяет запускать тесты без локального файла .env."""

import os


os.environ.setdefault("SECRET_KEY", "pytest-only-secret-not-for-deployment-32-characters")
