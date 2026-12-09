import os
import sys
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[2]
SCENES = REPO / "scenes"
sys.path.insert(0, str(REPO / "host"))


@pytest.fixture(autouse=True)
def sd_home(tmp_path, monkeypatch):
    monkeypatch.setenv("SD_HOME", str(tmp_path / "sdhome"))
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    monkeypatch.delenv("ANTHROPIC_AUTH_TOKEN", raising=False)
    return tmp_path / "sdhome"


@pytest.fixture
def app():
    from stuntdouble.core import App
    from stuntdouble.db import DB, home
    return App(DB(home() / "test.db"), SCENES)
