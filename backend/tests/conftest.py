"""Force a throwaway SQLite database before any app module reads settings,
so tests can never touch the database configured in backend/.env."""
import os
import tempfile

_db = os.path.join(tempfile.mkdtemp(prefix="arcflow-test-"), "test.db")
os.environ["DATABASE_URL"] = f"sqlite:///{_db}"
os.environ["FRONTEND_URL"] = "http://localhost:3000"
os.environ["BREVO_API_KEY"] = ""
os.environ.setdefault("SECRET_KEY", "test-secret-key-not-for-production")
os.environ["EMAIL_DOMAIN_CHECK"] = "false"  # no real DNS lookups in tests
os.environ["GEOIP_LOOKUP"] = "false"  # no third-party calls in tests
