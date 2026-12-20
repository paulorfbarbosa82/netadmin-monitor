"""
NetAdmin Monitor - Base Model + enum helper
"""
from sqlalchemy import Enum as SAEnum
from sqlalchemy.dialects.postgresql import ENUM as PGEnum
from sqlalchemy.orm import DeclarativeBase


class Base(DeclarativeBase):
    pass


def _values(enum_cls):
    return [member.value for member in enum_cls]


def pg_enum(enum_cls, name: str | None = None, schema: str | None = None):
    """Map a Python Enum to the database.

    - With ``name``: use the existing native PostgreSQL ENUM created by init-scripts
      (never re-created by SQLAlchemy).
    - Without: store as VARCHAR (the SQL columns are VARCHAR, not enums).
    In both cases persist the enum *value* (e.g. "router"), not the member name.
    """
    if name:
        return PGEnum(enum_cls, name=name, schema=schema, create_type=False, values_callable=_values)
    return SAEnum(enum_cls, native_enum=False, length=50, values_callable=_values)
