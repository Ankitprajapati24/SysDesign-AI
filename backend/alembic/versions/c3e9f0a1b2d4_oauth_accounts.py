"""oauth_accounts table ("Continue with Google")

Revision ID: c3e9f0a1b2d4
Revises: b2d8e9f0a1c3
"""
from alembic import op
import sqlalchemy as sa

revision = "c3e9f0a1b2d4"
down_revision = "b2d8e9f0a1c3"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "oauth_accounts",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("provider", sa.String(20), nullable=False),
        sa.Column("subject", sa.String(255), nullable=False),
        sa.Column("email", sa.String()),
        sa.Column("created_at", sa.DateTime()),
        sa.UniqueConstraint("provider", "subject", name="uq_oauth_provider_subject"),
    )
    op.create_index("ix_oauth_accounts_id", "oauth_accounts", ["id"])
    op.create_index("ix_oauth_accounts_user_id", "oauth_accounts", ["user_id"])


def downgrade():
    op.drop_index("ix_oauth_accounts_user_id", table_name="oauth_accounts")
    op.drop_index("ix_oauth_accounts_id", table_name="oauth_accounts")
    op.drop_table("oauth_accounts")
