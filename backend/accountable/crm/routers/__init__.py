"""Gathers the CRM's routers into the one router main.py includes."""

from fastapi import APIRouter

from accountable.crm.routers import activities, contacts, dashboard, deals, meta, organizations, pipeline, search

router = APIRouter()
for area in (meta, organizations, contacts, deals, activities, pipeline, search, dashboard):
    router.include_router(area.router)
