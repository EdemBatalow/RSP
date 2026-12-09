from fastapi import APIRouter

from app.api.v1 import admin, auth, calculator, equipment, health, offers, projects, reference

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(calculator.router)
api_router.include_router(equipment.router)
api_router.include_router(reference.router)
api_router.include_router(projects.router)
api_router.include_router(offers.router)
api_router.include_router(auth.router)
api_router.include_router(admin.router)

__all__ = ["api_router"]
