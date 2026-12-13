from fastapi import APIRouter
from fastapi.responses import FileResponse

from ..schemas import ReportRequest, SettingsIn
from ..services import reports, settings_service

router = APIRouter(tags=["reports & settings"])
MEDIA = {"html": "text/html", "json": "application/json", "csv": "text/csv"}


@router.post("/reports", status_code=201)
def create(req: ReportRequest):
    return reports.generate(req.run_id, req.format, req.title)


@router.get("/reports")
def list_all():
    return reports.list_all()


@router.get("/reports/{rid}/download")
def download(rid: str):
    p, fmt = reports.file_path(rid)
    return FileResponse(p, media_type=MEDIA[fmt], filename=f"{rid}.{fmt}")


@router.get("/settings")
def get_settings_():
    return settings_service.get_all()


@router.put("/settings")
def put_settings(body: SettingsIn):
    return settings_service.update(body.model_dump(exclude_none=True))
