"""In the stands: an old man, bald with a white beard, in a toga. One arm is enough for him."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from folk import Person, make, toga  # noqa: E402

PERSON = Person(tall=0.97, wide=1.0, sleeve=0.55, hem=0.14, belt=False, cut="ring", beard=0.8, hair_mat="linen", hair=(1.0, 1.0, 1.0), slouch=14, one_arm=True, skin=(0.96, 0.92, 0.88),
                extras=[toga])

if __name__ == "__main__":
    make("spectatorElder", PERSON)
