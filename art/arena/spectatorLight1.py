"""In the stands, far away and on weak devices: a man."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from folk import Person, make  # noqa: E402

PERSON = Person(light=True)

if __name__ == "__main__":
    make("spectatorLight1", PERSON, 200)
