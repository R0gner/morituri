"""In the stands: a woman in a long dress with a cloth over head and shoulders."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from folk import Person, make, veil  # noqa: E402

PERSON = Person(tall=0.95, wide=0.88, bust=0.022, shoulder=0.165, sleeve=0.80, hem=0.12, belt=False, cut="none", slouch=5, skin=(1.0, 0.98, 0.95), arm=0.9,
                extras=[lambda p, b, J: veil(p, b, J, "linen", (1.0, 0.95, 0.86))])

if __name__ == "__main__":
    make("spectatorVeiled", PERSON)
