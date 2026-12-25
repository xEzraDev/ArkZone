"""Current release smoke test: session-only city → cave → breakthrough → city → reload, without WebGL at two phone sizes.
Includes 59/60 and 299/300 Qi gates, generated button art, touch bounds and no saves.
Full visual / Three.js / time-of-day / touch suite: tests/abode-browser.py.
"""
from pathlib import Path
import subprocess
import sys

if __name__ == "__main__":
    suite = Path(__file__).with_name("abode-browser.py")
    subprocess.run([sys.executable, str(suite), "--case", "small", "fallback", *sys.argv[1:]], check=True)
