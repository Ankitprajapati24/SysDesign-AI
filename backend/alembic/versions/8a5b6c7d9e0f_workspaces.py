"""workspaces and workspace_projects tables

Revision ID: 8a5b6c7d9e0f
Revises: 7f4a5b6c8d9e
"""
from alembic import op
import sqlalchemy as sa

revision = "8a5b6c7d9e0f"
down_revision = "7f4a5b6c8d9e"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "workspaces",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("owner_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(length=50), nullable=False),
        sa.Column("is_default", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(), nullable=True),
    )
    op.create_index("ix_workspaces_id", "workspaces", ["id"])
    op.create_index("ix_workspaces_owner_id", "workspaces", ["owner_id"])
    op.create_index("uq_workspaces_one_default", "workspaces", ["owner_id"], unique=True,
                    postgresql_where=sa.text("is_default"))
    op.create_table(
        "workspace_projects",
        sa.Column("project_id", sa.Integer(), sa.ForeignKey("projects.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("workspace_id", sa.Integer(), sa.ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False),
    )
    op.create_index("ix_workspace_projects_workspace", "workspace_projects", ["workspace_id"])


def downgrade():
    op.drop_table("workspace_projects")
    op.drop_table("workspaces")
