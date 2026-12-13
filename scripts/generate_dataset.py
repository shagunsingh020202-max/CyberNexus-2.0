"""Generate the synthetic demonstration dataset: datasets/synthetic_flows.csv"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from backend.app.core.config import get_settings  # noqa: E402
from backend.app.demo.generator import generate  # noqa: E402

if __name__ == "__main__":
    out = get_settings().demo_dataset_path
    out.parent.mkdir(parents=True, exist_ok=True)
    df = generate()
    df.to_csv(out, index=False)
    print(f"Wrote {len(df)} synthetic flows to {out}")
    print(df["attack_type"].value_counts().to_string())
