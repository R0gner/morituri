"""In the stands, far away and on weak devices: a woman with a cloth over her head."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from folk import Person, make  # noqa: E402

PERSON = Person(light=True, tall=0.95, wide=0.9, hem=0.14, cut="scarf")

if __name__ == "__main__":
    make("spectatorLight2", PERSON, 200)
