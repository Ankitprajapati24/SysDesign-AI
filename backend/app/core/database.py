from sqlalchemy import create_engine
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker
from backend.app.core.config import settings


def _normalise_db_url(url: str) -> str:
    # We install psycopg2. SQLAlchemy 2.1+ maps a bare "postgresql://" URL to
    # psycopg v3 instead, which is not installed and crashes the app at
    # startup. Render/Neon also hand out "postgres://", which SQLAlchemy
    # rejects. Pin the driver explicitly.
    for prefix in ("postgresql://", "postgres://"):
        if url.startswith(prefix):
            return "postgresql+psycopg2://" + url[len(prefix):]
    return url


DATABASE_URL = _normalise_db_url(settings.DATABASE_URL)
is_sqlite = DATABASE_URL.startswith("sqlite")

if is_sqlite:
    engine = create_engine(
        DATABASE_URL,
        connect_args={"check_same_thread": False}
    )
else:
    engine = create_engine(
        DATABASE_URL,
        pool_pre_ping=True,      # test connection before using it
        pool_recycle=300,        # recycle connections every 5 min
        pool_size=5,             # smaller pool for serverless DB
        max_overflow=10,
    )
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
