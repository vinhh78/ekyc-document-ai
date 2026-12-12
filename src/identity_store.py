import json
from datetime import datetime
from pathlib import Path
import numpy as np


class IdentityStore:
    """Lightweight JSON-backed 1:N face embedding registry for duplicate detection."""

    def __init__(self, db_path="data/identities.json", dup_threshold=0.55):
        self.db_path = Path(db_path)
        self.dup_threshold = dup_threshold
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self.records = self._load()

    def _load(self):
        if not self.db_path.exists():
            return []
        try:
            with open(self.db_path, "r", encoding="utf-8") as f:
                data = json.load(f)
                return data if isinstance(data, list) else []
        except (json.JSONDecodeError, OSError):
            return []

    def _save(self):
        with open(self.db_path, "w", encoding="utf-8") as f:
            json.dump(self.records, f, ensure_ascii=False, indent=2)

    def check_duplicate(self, embedding, current_id_number=None):
        if embedding is None or not self.records:
            return {
                "status": "new",
                "is_duplicate": False,
                "matched_record": None,
                "total_registered": len(self.records),
            }

        best_score = -1.0
        best_record = None
        for rec in self.records:
            rec_emb = np.asarray(rec["embedding"], dtype=np.float32)
            score = float(np.dot(embedding, rec_emb))
            if score > best_score:
                best_score = score
                best_record = rec

        if best_record is not None and best_score >= self.dup_threshold:
            same_id = (
                current_id_number
                and current_id_number != "Not detected"
                and best_record.get("id_number") == current_id_number
            )
            return {
                "status": "reverified" if same_id else "duplicate",
                "is_duplicate": not same_id,
                "matched_record": {
                    "id_number": best_record.get("id_number", "Unknown"),
                    "full_name": best_record.get("full_name", "Unknown"),
                    "similarity": round(best_score, 4),
                    "created_at": best_record.get("created_at", ""),
                },
                "total_registered": len(self.records),
            }

        return {
            "status": "new",
            "is_duplicate": False,
            "matched_record": None,
            "total_registered": len(self.records),
        }

    def register(self, id_number, full_name, dob, embedding):
        if embedding is None:
            return False

        # Avoid duplicating an existing record with the exact same id_number
        if id_number and id_number != "Not detected":
            for rec in self.records:
                if rec.get("id_number") == id_number:
                    return False

        self.records.append(
            {
                "id_number": id_number or "Not detected",
                "full_name": full_name or "Not detected",
                "dob": dob or "Not detected",
                "embedding": [round(float(x), 6) for x in embedding],
                "created_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            }
        )
        self._save()
        return True

    def list_public(self):
        return [
            {
                "id_number": r.get("id_number"),
                "full_name": r.get("full_name"),
                "dob": r.get("dob"),
                "created_at": r.get("created_at"),
            }
            for r in reversed(self.records)
        ]

    def clear(self):
        self.records = []
        self._save()
