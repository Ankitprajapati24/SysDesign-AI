"""add project_versions table

Revision ID: 4c1d2e3f5a6b
Revises: 3b56dd473819
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "4c1d2e3f5a6b"
down_revision: Union[str, None] = "3b56dd473819"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "project_versions",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("project_id", sa.Integer(), sa.ForeignKey("projects.id", ondelete="CASCADE"), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("artifacts_json", sa.Text(), nullable=False),
        sa.Column("summary", sa.Text(), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(), nullable=True),
        sa.UniqueConstraint("project_id", "version", name="uq_project_version"),
    )
    op.create_index("ix_project_versions_id", "project_versions", ["id"])
    op.create_index("ix_project_versions_project_id", "project_versions", ["project_id"])


def downgrade() -> None:
    op.drop_index("ix_project_versions_project_id", table_name="project_versions")
    op.drop_index("ix_project_versions_id", table_name="project_versions")
    op.drop_table("project_versions")
