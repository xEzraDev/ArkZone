"""Current release smoke test: user-facing journey without WebGL at two viewport sizes.
Full visual / Three.js / time-of-day / touch suite: tests/abode-browser.py.
"""
from pathlib import Path
import subprocess
import sys

if __name__ == "__main__":
    suite = Path(__file__).with_name("abode-browser.py")
    subprocess.run([sys.executable, str(suite), "--case", "small", "fallback", *sys.argv[1:]], check=True)
