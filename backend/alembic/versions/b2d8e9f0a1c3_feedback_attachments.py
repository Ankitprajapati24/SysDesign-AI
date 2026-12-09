"""feedback_attachments table (voice notes and screenshots on reports)

Revision ID: b2d8e9f0a1c3
Revises: a1c7d8e9f0b2
"""
from alembic import op
import sqlalchemy as sa

revision = "b2d8e9f0a1c3"
down_revision = "a1c7d8e9f0b2"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "feedback_attachments",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("report_id", sa.Integer(), sa.ForeignKey("feedback_reports.id", ondelete="CASCADE"), nullable=False),
        sa.Column("kind", sa.String(10), nullable=False),
        sa.Column("mime", sa.String(40), nullable=False),
        sa.Column("size", sa.Integer(), nullable=False),
        sa.Column("duration_sec", sa.Integer()),
        sa.Column("data", sa.LargeBinary(), nullable=False),
        sa.Column("created_at", sa.DateTime()),
    )
    op.create_index("ix_feedback_attachments_report_id", "feedback_attachments", ["report_id"])


def downgrade():
    op.drop_table("feedback_attachments")
