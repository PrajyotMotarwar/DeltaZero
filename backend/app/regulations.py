"""Index the supplied local editions without external transmission."""
import os
import re
from pathlib import Path
from .knowledge import ingest, Passage, engine

if __name__=="__main__":
    Passage.__table__.create(engine,checkfirst=True)
    folder=Path(os.getenv("F1_DIR",Path(__file__).resolve().parents[2]/"F1"))
    for path in sorted(folder.glob("FIA * Regulations *.pdf")):
        match=re.search(r"FIA (\d{4}).*Iss (\d+)\s+-\s*(\d{4}-\d{2}-\d{2})",path.name,re.I)
        if match:
            year,version,day=match.groups()
            print(path.name,ingest(path.read_bytes(),path.name,int(year),"local upload",version,"Rights unverified",day))
