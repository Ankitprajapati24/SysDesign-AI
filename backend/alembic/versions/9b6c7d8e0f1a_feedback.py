"""feedback_reports and feedback_messages tables

Revision ID: 9b6c7d8e0f1a
Revises: 8a5b6c7d9e0f
"""
from alembic import op
import sqlalchemy as sa

revision = "9b6c7d8e0f1a"
down_revision = "8a5b6c7d9e0f"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "feedback_reports",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("contact_email", sa.String(254)),
        sa.Column("source", sa.String(10), nullable=False),
        sa.Column("kind", sa.String(20), nullable=False),
        sa.Column("status", sa.String(20), nullable=False),
        sa.Column("message", sa.Text()),
        sa.Column("page", sa.String(300)),
        sa.Column("action", sa.String(300)),
        sa.Column("error_message", sa.Text()),
        sa.Column("error_details", sa.Text()),
        sa.Column("breadcrumbs", sa.Text()),
        sa.Column("user_agent", sa.String(400)),
        sa.Column("ip", sa.String(64)),
        sa.Column("country", sa.String(80)),
        sa.Column("city", sa.String(120)),
        sa.Column("timezone", sa.String(64)),
        sa.Column("client_time", sa.String(40)),
        sa.Column("screen", sa.String(40)),
        sa.Column("app_version", sa.String(40)),
        sa.Column("fingerprint", sa.String(64)),
        sa.Column("occurrences", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("last_seen_at", sa.DateTime()),
        sa.Column("admin_note", sa.Text()),
        sa.Column("has_unread_reply", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("resolved_at", sa.DateTime()),
        sa.Column("rating", sa.String(10)),
        sa.Column("rating_comment", sa.Text()),
        sa.Column("rated_at", sa.DateTime()),
        sa.Column("created_at", sa.DateTime()),
        sa.Column("updated_at", sa.DateTime()),
    )
    op.create_index("ix_feedback_reports_user_id", "feedback_reports", ["user_id"])
    op.create_index("ix_feedback_reports_fingerprint", "feedback_reports", ["fingerprint"])
    op.create_index("ix_feedback_reports_created_at", "feedback_reports", ["created_at"])
    op.create_index("ix_feedback_status_created", "feedback_reports", ["status", "created_at"])
    op.create_table(
        "feedback_messages",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("report_id", sa.Integer(), sa.ForeignKey("feedback_reports.id", ondelete="CASCADE"), nullable=False),
        sa.Column("author", sa.String(10), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime()),
    )
    op.create_index("ix_feedback_messages_report_id", "feedback_messages", ["report_id"])


def downgrade():
    op.drop_table("feedback_messages")
    op.drop_table("feedback_reports")
