"""email_verifications table (soft email verification)

Revision ID: 6e3f4a5b7c8d
Revises: 5d2e3f4a6b7c
"""
from alembic import op
import sqlalchemy as sa

revision = "6e3f4a5b7c8d"
down_revision = "5d2e3f4a6b7c"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "email_verifications",
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("verified_at", sa.DateTime(), nullable=True),
        sa.Column("code_hash", sa.String(length=64), nullable=True),
        sa.Column("code_created_at", sa.DateTime(), nullable=True),
        sa.Column("code_expires_at", sa.DateTime(), nullable=True),
    )


def downgrade():
    op.drop_table("email_verifications")
