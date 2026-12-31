"""In the stands: a man with a child on his shoulders. Stands at the back, or nobody behind him would see anything."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from folk import Person, child, make  # noqa: E402

PERSON = Person(wide=1.04, sleeve=0.38, cut="none", beard=0.5, one_arm=True, slouch=4, extras=[child])

if __name__ == "__main__":
    make("spectatorFather", PERSON, 1750)
