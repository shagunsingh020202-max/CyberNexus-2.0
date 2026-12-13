from typing import Optional

from fastapi import APIRouter

from ..services import investigate

router = APIRouter(prefix="/investigate", tags=["investigation"])


@router.get("/ip/{ip}")
def ip_dossier(ip: str, run_id: Optional[str] = None):
    return investigate.investigate_ip(ip, run_id)


@router.get("/flow/{flow_id}")
def flow(flow_id: str, run_id: Optional[str] = None):
    return investigate.investigate_flow(flow_id, run_id)
