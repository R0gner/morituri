"""In the stands: a woman with her hair in a knot who waves a cloth."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from folk import Person, make, waved  # noqa: E402

PERSON = Person(tall=0.96, wide=0.86, bust=0.026, shoulder=0.165, sleeve=0.24, hem=0.14, cut="bun", hair=(1.0, 0.72, 0.5), slouch=4, arm=0.86, skin=(1.0, 1.0, 1.0), extras=[waved])

if __name__ == "__main__":
    make("spectatorWaver", PERSON)
