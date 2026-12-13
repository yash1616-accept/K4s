"""add multi cluster and agent tables

Revision ID: 2a9c4e1b7f02
Revises: 187bda005841
Create Date: 2026-12-13 13:15:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "2a9c4e1b7f02"
down_revision: Union[str, Sequence[str], None] = "187bda005841"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "clusters",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("uid", sa.String(length=36), nullable=False),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column("namespace", sa.String(length=100), nullable=False),
        sa.Column("mode", sa.String(length=20), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column("description", sa.String(length=255), nullable=True),
        sa.Column("agent_version", sa.String(length=50), nullable=True),
        sa.Column("kubernetes_version", sa.String(length=50), nullable=True),
        sa.Column("last_heartbeat_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_snapshot_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("owner_id", sa.Integer(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("mode IN ('direct', 'agent')", name="valid_cluster_mode"),
        sa.CheckConstraint(
            "status IN ('pending', 'online', 'offline', 'revoked')",
            name="valid_cluster_status",
        ),
        sa.ForeignKeyConstraint(["owner_id"], ["users.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_clusters_name"), "clusters", ["name"], unique=True)
    op.create_index(op.f("ix_clusters_owner_id"), "clusters", ["owner_id"], unique=False)
    op.create_index(op.f("ix_clusters_uid"), "clusters", ["uid"], unique=True)

    op.create_table(
        "cluster_enrollment_tokens",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("cluster_id", sa.Integer(), nullable=False),
        sa.Column("token_hash", sa.String(length=64), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_by_id", sa.Integer(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["cluster_id"], ["clusters.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["created_by_id"], ["users.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_cluster_enrollment_tokens_cluster_id"),
        "cluster_enrollment_tokens",
        ["cluster_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_cluster_enrollment_tokens_token_hash"),
        "cluster_enrollment_tokens",
        ["token_hash"],
        unique=True,
    )

    op.create_table(
        "agent_credentials",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("cluster_id", sa.Integer(), nullable=False),
        sa.Column("token_prefix", sa.String(length=16), nullable=False),
        sa.Column("token_hash", sa.String(length=64), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["cluster_id"], ["clusters.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_agent_credentials_cluster_id"),
        "agent_credentials",
        ["cluster_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_agent_credentials_token_hash"),
        "agent_credentials",
        ["token_hash"],
        unique=True,
    )

    op.create_table(
        "cluster_snapshots",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("cluster_id", sa.Integer(), nullable=False),
        sa.Column("nodes_json", sa.Text(), nullable=False),
        sa.Column("deployments_json", sa.Text(), nullable=False),
        sa.Column("pods_json", sa.Text(), nullable=False),
        sa.Column("services_json", sa.Text(), nullable=False),
        sa.Column("events_json", sa.Text(), nullable=False),
        sa.Column("summary_json", sa.Text(), nullable=True),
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
        op.f("ix_cluster_snapshots_cluster_id"),
        "cluster_snapshots",
        ["cluster_id"],
        unique=True,
    )

    op.create_table(
        "operation_jobs",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("cluster_id", sa.Integer(), nullable=False),
        sa.Column("created_by_id", sa.Integer(), nullable=False),
        sa.Column("operation_type", sa.String(length=50), nullable=False),
        sa.Column("payload_json", sa.Text(), nullable=False),
        sa.Column("idempotency_key", sa.String(length=128), nullable=True),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column("attempt_count", sa.Integer(), nullable=False),
        sa.Column("max_attempts", sa.Integer(), nullable=False),
        sa.Column("is_destructive", sa.Boolean(), nullable=False),
        sa.Column("lease_owner", sa.String(length=64), nullable=True),
        sa.Column("lease_expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("result_json", sa.Text(), nullable=True),
        sa.Column("error_message", sa.String(length=500), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("claimed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "status IN ('pending', 'claimed', 'succeeded', 'failed', 'expired', 'uncertain')",
            name="valid_operation_status",
        ),
        sa.ForeignKeyConstraint(["cluster_id"], ["clusters.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["created_by_id"], ["users.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "cluster_id",
            "idempotency_key",
            name="uq_operation_cluster_idempotency",
        ),
    )
    op.create_index(
        op.f("ix_operation_jobs_cluster_id"),
        "operation_jobs",
        ["cluster_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_operation_jobs_created_by_id"),
        "operation_jobs",
        ["created_by_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_operation_jobs_expires_at"),
        "operation_jobs",
        ["expires_at"],
        unique=False,
    )
    op.create_index(
        op.f("ix_operation_jobs_operation_type"),
        "operation_jobs",
        ["operation_type"],
        unique=False,
    )
    op.create_index(
        op.f("ix_operation_jobs_status"),
        "operation_jobs",
        ["status"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_operation_jobs_status"), table_name="operation_jobs")
    op.drop_index(op.f("ix_operation_jobs_operation_type"), table_name="operation_jobs")
    op.drop_index(op.f("ix_operation_jobs_expires_at"), table_name="operation_jobs")
    op.drop_index(op.f("ix_operation_jobs_created_by_id"), table_name="operation_jobs")
    op.drop_index(op.f("ix_operation_jobs_cluster_id"), table_name="operation_jobs")
    op.drop_table("operation_jobs")

    op.drop_index(op.f("ix_cluster_snapshots_cluster_id"), table_name="cluster_snapshots")
    op.drop_table("cluster_snapshots")

    op.drop_index(op.f("ix_agent_credentials_token_hash"), table_name="agent_credentials")
    op.drop_index(op.f("ix_agent_credentials_cluster_id"), table_name="agent_credentials")
    op.drop_table("agent_credentials")

    op.drop_index(
        op.f("ix_cluster_enrollment_tokens_token_hash"),
        table_name="cluster_enrollment_tokens",
    )
    op.drop_index(
        op.f("ix_cluster_enrollment_tokens_cluster_id"),
        table_name="cluster_enrollment_tokens",
    )
    op.drop_table("cluster_enrollment_tokens")

    op.drop_index(op.f("ix_clusters_uid"), table_name="clusters")
    op.drop_index(op.f("ix_clusters_owner_id"), table_name="clusters")
    op.drop_index(op.f("ix_clusters_name"), table_name="clusters")
    op.drop_table("clusters")
