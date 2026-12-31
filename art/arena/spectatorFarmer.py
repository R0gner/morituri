"""In the stands: a thin man, brown from the sun, under a hat of straw."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from folk import Person, make, straw_hat  # noqa: E402

PERSON = Person(tall=1.03, wide=0.84, sleeve=0.40, shoulder=0.18, slouch=16, beard=0.35, cut="ring", skin=(0.80, 0.72, 0.64), extras=[straw_hat])

if __name__ == "__main__":
    make("spectatorFarmer", PERSON)
