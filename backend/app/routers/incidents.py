from typing import Optional

from fastapi import APIRouter

from ..schemas import IncidentCreate, IncidentPatch, NoteCreate
from ..services import incidents

router = APIRouter(prefix="/incidents", tags=["incidents"])


@router.get("")
def list_all(status: Optional[str] = None):
    return incidents.list_all(status)


@router.get("/summary")
def summary():
    return incidents.summary()


@router.post("", status_code=201)
def create(p: IncidentCreate):
    return incidents.create(p.model_dump())


@router.get("/{iid}")
def get(iid: int):
    return incidents.get(iid)


@router.patch("/{iid}")
def patch(iid: int, p: IncidentPatch):
    return incidents.patch(iid, p.model_dump(exclude_none=True))


@router.post("/{iid}/notes", status_code=201)
def note(iid: int, n: NoteCreate):
    return incidents.add_note(iid, n.text)
