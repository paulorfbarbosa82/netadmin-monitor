"""
NetAdmin Monitor - Catalog API: sites and device types (models)
"""
import re
import unicodedata
from typing import List, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db_session
from app.models.inventory import Device, DeviceType, Site

sites_router = APIRouter()
device_types_router = APIRouter()


def slugify(*parts: str) -> str:
    text = " ".join(p for p in parts if p)
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-") or "item"


async def _unique_slug(db: AsyncSession, model, base: str, exclude_id: Optional[UUID] = None) -> str:
    slug, n = base, 2
    while True:
        q = select(model.id).where(model.slug == slug)
        found = (await db.execute(q)).scalar_one_or_none()
        if found is None or found == exclude_id:
            return slug
        slug = f"{base}-{n}"
        n += 1


# ---------------------------------------------------------------- Sites
class _Stripped(BaseModel):
    """Strip whitespace on all str fields before length validation."""
    @field_validator("*", mode="before")
    @classmethod
    def _strip(cls, v):
        return v.strip() if isinstance(v, str) else v


class SiteIn(_Stripped):
    name: str = Field(min_length=1, max_length=100)
    region: Optional[str] = None
    address: Optional[str] = None
    description: Optional[str] = None


class SiteRename(_Stripped):
    name: str = Field(min_length=1, max_length=100)


class SiteOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    name: str
    slug: str
    region: Optional[str] = None
    status: str = "active"


@sites_router.get("", response_model=List[SiteOut])
async def list_sites(db: AsyncSession = Depends(get_db_session)):
    return (await db.execute(select(Site).order_by(Site.name))).scalars().all()


@sites_router.post("", response_model=SiteOut, status_code=status.HTTP_201_CREATED)
async def create_site(body: SiteIn, db: AsyncSession = Depends(get_db_session)):
    name = body.name.strip()
    dup = (await db.execute(select(Site.id).where(Site.name.ilike(name)))).first()
    if dup:
        raise HTTPException(status.HTTP_409_CONFLICT, f"Já existe um site chamado '{name}'")
    site = Site(**{**body.model_dump(), "name": name}, slug=await _unique_slug(db, Site, slugify(name)))
    db.add(site)
    await db.commit()
    await db.refresh(site)
    return site


@sites_router.patch("/{site_id}", response_model=SiteOut)
async def rename_site(site_id: UUID, body: SiteRename, db: AsyncSession = Depends(get_db_session)):
    site = await db.get(Site, site_id)
    if not site:
        raise HTTPException(404, "Site não encontrado")
    name = body.name.strip()
    dup = (await db.execute(select(Site.id).where(Site.name.ilike(name), Site.id != site_id))).first()
    if dup:
        raise HTTPException(status.HTTP_409_CONFLICT, f"Já existe um site chamado '{name}'")
    site.name = name  # slug is kept stable on rename (used as identifier elsewhere)
    await db.commit()
    await db.refresh(site)
    return site


# ---------------------------------------------------------------- Device types
class DeviceTypeIn(_Stripped):
    manufacturer: str = Field(min_length=1, max_length=100)
    model: str = Field(min_length=1, max_length=100)


class DeviceTypeOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    manufacturer: str
    model: str
    slug: str


@device_types_router.get("", response_model=List[DeviceTypeOut])
async def list_device_types(db: AsyncSession = Depends(get_db_session)):
    return (await db.execute(select(DeviceType).order_by(DeviceType.manufacturer, DeviceType.model))).scalars().all()


async def _check_type_dup(db, manufacturer, model, exclude_id=None):
    q = select(DeviceType.id).where(DeviceType.manufacturer.ilike(manufacturer), DeviceType.model.ilike(model))
    if exclude_id:
        q = q.where(DeviceType.id != exclude_id)
    if (await db.execute(q)).first():
        raise HTTPException(status.HTTP_409_CONFLICT, f"O modelo '{manufacturer} {model}' já existe")


@device_types_router.post("", response_model=DeviceTypeOut, status_code=status.HTTP_201_CREATED)
async def create_device_type(body: DeviceTypeIn, db: AsyncSession = Depends(get_db_session)):
    manufacturer, model = body.manufacturer.strip(), body.model.strip()
    await _check_type_dup(db, manufacturer, model)
    dt = DeviceType(manufacturer=manufacturer, model=model,
                    slug=await _unique_slug(db, DeviceType, slugify(manufacturer, model)),
                    ports=[], sensors=[], capabilities={})
    db.add(dt)
    await db.commit()
    await db.refresh(dt)
    return dt


@device_types_router.patch("/{type_id}", response_model=DeviceTypeOut)
async def rename_device_type(type_id: UUID, body: DeviceTypeIn, db: AsyncSession = Depends(get_db_session)):
    dt = await db.get(DeviceType, type_id)
    if not dt:
        raise HTTPException(404, "Modelo não encontrado")
    manufacturer, model = body.manufacturer.strip(), body.model.strip()
    await _check_type_dup(db, manufacturer, model, exclude_id=type_id)
    dt.manufacturer, dt.model = manufacturer, model
    await db.commit()
    await db.refresh(dt)
    return dt
