"""add monitoring samples table

Revision ID: 3c7e1f9b2a10
Revises: 2a9c4e1b7f02
Create Date: 2026-12-14 15:10:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "3c7e1f9b2a10"
down_revision: Union[str, Sequence[str], None] = "2a9c4e1b7f02"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "monitoring_samples",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("cluster_id", sa.Integer(), nullable=True),
        sa.Column("cpu_utilization_pct", sa.Float(), nullable=True),
        sa.Column("memory_utilization_pct", sa.Float(), nullable=True),
        sa.Column("nodes_ready", sa.Integer(), nullable=False),
        sa.Column("nodes_total", sa.Integer(), nullable=False),
        sa.Column("pods_running", sa.Integer(), nullable=False),
        sa.Column("pods_total", sa.Integer(), nullable=False),
        sa.Column("restarts_total", sa.Integer(), nullable=False),
        sa.Column("api_error_rate_pct", sa.Float(), nullable=False),
        sa.Column("api_avg_latency_ms", sa.Float(), nullable=False),
        sa.Column(
            "collected_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["cluster_id"], ["clusters.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_monitoring_samples_cluster_id"),
        "monitoring_samples",
        ["cluster_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_monitoring_samples_collected_at"),
        "monitoring_samples",
        ["collected_at"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(
        op.f("ix_monitoring_samples_collected_at"), table_name="monitoring_samples"
    )
    op.drop_index(
        op.f("ix_monitoring_samples_cluster_id"), table_name="monitoring_samples"
    )
    op.drop_table("monitoring_samples")
