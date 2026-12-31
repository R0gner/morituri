"""In the stands: somebody in a long cloak with a hood."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from folk import Person, make, veil  # noqa: E402

PERSON = Person(wide=1.08, sleeve=0.86, hem=0.14, belt=False, cut="none", beard=0.7, slouch=15, folds=0.18, skin=(0.92, 0.88, 0.84), dress=(0.86, 0.82, 0.78),
                extras=[lambda p, b, J: veil(p, b, J, point=0.05)])

if __name__ == "__main__":
    make("spectatorHooded", PERSON)
