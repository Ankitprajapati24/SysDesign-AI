"""chat_messages table (interactive project chat)

Revision ID: a1c7d8e9f0b2
Revises: 9b6c7d8e0f1a
"""
from alembic import op
import sqlalchemy as sa

revision = "a1c7d8e9f0b2"
down_revision = "9b6c7d8e0f1a"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "chat_messages",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("project_id", sa.Integer(), sa.ForeignKey("projects.id", ondelete="CASCADE"), nullable=False),
        sa.Column("role", sa.String(10), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("intent", sa.String(20)),
        sa.Column("created_at", sa.DateTime()),
    )
    op.create_index("ix_chat_messages_project_id", "chat_messages", ["project_id"])


def downgrade():
    op.drop_table("chat_messages")
