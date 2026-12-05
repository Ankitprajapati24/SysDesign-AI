"""user_settings table (display name, preferences, sign-out-everywhere)

Revision ID: 7f4a5b6c8d9e
Revises: 6e3f4a5b7c8d
"""
from alembic import op
import sqlalchemy as sa

revision = "7f4a5b6c8d9e"
down_revision = "6e3f4a5b7c8d"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "user_settings",
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("display_name", sa.String(length=50), nullable=True),
        sa.Column("preferences", sa.Text(), nullable=True),
        sa.Column("session_version", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("updated_at", sa.DateTime(), nullable=True),
    )


def downgrade():
    op.drop_table("user_settings")
