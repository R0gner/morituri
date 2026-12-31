"""In the stands: a heavy man with a full beard and a cup of bronze."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from folk import Person, cup, make  # noqa: E402

PERSON = Person(wide=1.24, belly=0.085, sleeve=0.34, shoulder=0.20, cut="curls", beard=1.0, slouch=2, one_arm=True, folds=0.11, skin=(1.0, 0.90, 0.84), hair=(1.0, 0.75, 0.55), extras=[cup])

if __name__ == "__main__":
    make("spectatorDrinker", PERSON)
