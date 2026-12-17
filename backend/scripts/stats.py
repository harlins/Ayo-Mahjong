"""Print the usage statistics: python scripts/stats.py [days]  (run from backend/)."""

from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.config import settings
from app.server.stats import StatsStore

days = int(sys.argv[1]) if len(sys.argv) > 1 else 14
print(json.dumps(StatsStore(settings.data_dir / "stats.sqlite3").summary(days=days), indent=2, ensure_ascii=False))
