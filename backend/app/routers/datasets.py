from fastapi import APIRouter, File, UploadFile

from ..services import datasets

router = APIRouter(prefix="/datasets", tags=["datasets"])


@router.get("")
def list_all():
    return datasets.list_datasets()


@router.post("/validate")
async def validate(file: UploadFile = File(...)):
    """Validate a CSV without storing it."""
    _, report = datasets.parse_and_validate(await file.read(), file.filename or "")
    return report


@router.post("/upload", status_code=201)
async def upload(file: UploadFile = File(...)):
    """Validate and store a CSV. Rejected rows are reported; a file with zero valid rows is refused."""
    return datasets.save_upload(await file.read(), file.filename or "")


@router.get("/{dataset_id}")
def get_one(dataset_id: str):
    return datasets.get_dataset(dataset_id)
