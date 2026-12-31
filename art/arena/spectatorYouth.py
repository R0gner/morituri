"""In the stands: a young man with short hair in a tunic, both arms up at once."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from folk import Person, make  # noqa: E402

PERSON = Person(wide=0.95, sleeve=0.30, slouch=9, tall=1.01, folds=0.17)

if __name__ == "__main__":
    make("spectatorYouth", PERSON)
