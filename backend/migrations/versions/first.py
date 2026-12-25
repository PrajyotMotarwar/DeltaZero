from alembic import op
from app.core.db import Base
from app import jobs, knowledge
from app.models import entities

revision="dz001"
down_revision=None


def upgrade():
    bind=op.get_bind()
    Base.metadata.create_all(bind=bind)
    if bind.dialect.name=="postgresql":
        op.execute("CREATE EXTENSION IF NOT EXISTS vector")
        op.execute("ALTER TABLE knowledge_passages ADD COLUMN IF NOT EXISTS embedding vector(1024)")
        op.execute("ALTER TABLE knowledge_passages ADD COLUMN IF NOT EXISTS embedding_model text")
        op.execute("CREATE INDEX IF NOT EXISTS passage_cos ON knowledge_passages USING hnsw (embedding vector_cosine_ops)")


def downgrade():
    raise RuntimeError("Restore a verified backup to preserve legacy tables")
