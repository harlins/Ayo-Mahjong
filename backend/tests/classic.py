"""HouseRules pinned to the Mahjong KIM (classic) table, for tests written against that table."""

from dataclasses import dataclass

from app.engine.rules import HouseRules as _HouseRules
from app.engine.rules import Ruleset


@dataclass
class ClassicRules(_HouseRules):
    ruleset: Ruleset = "kim_classic"
