import hashlib
import io
import os
import re
from datetime import datetime, timezone
from pathlib import Path

import httpx
from fastapi import APIRouter, HTTPException, UploadFile, Query
from pypdf import PdfReader
from sqlalchemy import Column, Integer, String, Text, JSON, select, or_, text

from .core.db import Base, SessionLocal, engine

router=APIRouter(prefix="/api/v1/knowledge")
model=os.getenv("EMBEDDING_MODEL","bge-m3")


class Passage(Base):
    __tablename__="knowledge_passages"
    id=Column(String(90),primary_key=True)
    document=Column(String(64),index=True)
    year=Column(Integer,index=True)
    page=Column(Integer)
    body=Column(Text)
    info=Column(JSON)


def embed(inputs):
    try:
        resp=httpx.post(os.getenv("OLLAMA_HOST","http://127.0.0.1:11434").rstrip("/")+"/api/embed",
                        json={"model":model,"input":inputs},timeout=90)
        resp.raise_for_status()
        vectors=resp.json()["embeddings"]
        if len(vectors)!=len(inputs) or any(len(v)!=1024 for v in vectors):
            raise ValueError()
        return vectors
    except (httpx.HTTPError,ValueError,KeyError,TypeError):
        raise HTTPException(503,"Embedding service unavailable or unexpected dimension") from None


def ingest(raw,name,year=None,source="",version="",license="",published="",semantic=False):
    digest=hashlib.sha256(raw).hexdigest()
    ext=Path(name).suffix.lower()
    if ext not in (".pdf",".txt",".md",".csv") or not 0<len(raw)<=10_000_000:
        raise HTTPException(422,"Expected PDF, text, Markdown or CSV under 10 MB")
    with SessionLocal.begin() as db:
        if db.get(Passage,digest+"-0"):
            return dict(document=digest,duplicate=True)
        try:
            if ext==".pdf":
                pdf=PdfReader(io.BytesIO(raw))
                if pdf.is_encrypted or len(pdf.pages)>500:
                    raise ValueError()
                pages=(page.extract_text() or "" for page in pdf.pages)
            else:
                pages=[raw.decode("utf-8-sig")]
            passages=[]
            for page,content in enumerate(pages,1):
                if "\x00" in content:
                    raise ValueError()
                words=content.split()
                for i in range(0,len(words),160):
                    passages.append(Passage(id=f"{digest}-{len(passages)}",document=digest,year=year,page=page,
                        body=" ".join(words[i:i+190]),info=dict(name=name,source=source,version=version,
                        license=license,published=published,ingested=datetime.now(timezone.utc).isoformat())))
                    if len(passages)>2500:
                        raise ValueError()
            if not passages:
                raise ValueError()
        except Exception:
            raise HTTPException(422,"Unreadable, empty or oversized document") from None
        db.add_all(passages)
        db.flush()
        if semantic:
            if engine.dialect.name!="postgresql":
                raise HTTPException(409,"Semantic indexing requires migrated PostgreSQL")
            for i in range(0,len(passages),16):
                batch=passages[i:i+16]
                for row,v in zip(batch,embed([p.body for p in batch])):
                    db.execute(text("UPDATE knowledge_passages SET embedding=CAST(:v AS vector), embedding_model=:m WHERE id=:id"),
                               dict(id=row.id,v=str(v),m=model))
    return dict(document=digest,chunks=len(passages),semantic=semantic)


@router.post("")
def upload(file:UploadFile,year:int|None=None,source:str=Query("",max_length=500),version:str=Query("",max_length=80),
           license:str=Query("",max_length=120),published:str=Query("",max_length=32),semantic:bool=False):
    return ingest(file.file.read(10000001),Path(file.filename or "").name,year,source,version,license,published,semantic)


@router.get("")
def search(q:str=Query(min_length=2,max_length=500),year:int|None=None,semantic:bool=False):
    tokens=list(dict.fromkeys(re.findall(r"[a-z0-9]{3,}",q.lower())))[:12]
    with SessionLocal() as db:
        stmt=select(Passage)
        if year:
            stmt=stmt.where(Passage.year==year)
        if semantic:
            if engine.dialect.name!="postgresql":
                raise HTTPException(409,"Semantic retrieval requires PostgreSQL")
            stmt=stmt.where(text("embedding_model=:model")).order_by(text("embedding <=> CAST(:v AS vector)")).params(model=model,v=str(embed([q])[0]))
            rows=db.scalars(stmt.limit(5)).all()
        elif tokens:
            rows=db.scalars(stmt.where(or_(*(Passage.body.ilike("%"+t+"%") for t in tokens))).limit(500)).all()
            rows=sorted(rows,key=lambda r:sum(t in r.body.lower() for t in tokens),reverse=True)[:5]
        else:
            rows=[]
        return [dict(**r.info,page=r.page,year=r.year,excerpt=r.body,id=r.id) for r in rows]
