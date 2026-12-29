"""Build step: write the prediction trees as flat arrays next to the frozen weights."""
import sys
from pathlib import Path

import numpy as np

from hydraulic.runtime import packed

if __name__ == '__main__':
    folder = sys.argv[1]
    names = ('left', 'right', 'index', 'cut', 'value', 'roots', 'head', 'n', 'depth')
    np.savez(Path(folder)/'packed.npz', **dict(zip(names, packed(folder))))
