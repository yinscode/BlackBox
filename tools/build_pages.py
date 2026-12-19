"""Package only the self-contained synthetic demo for GitHub Pages."""

import shutil
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DESTINATION = ROOT / "_site"


class DemoParser(HTMLParser):
    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)
        if tag in ("script", "img", "iframe", "audio", "video") and attributes.get(
            "src"
        ):
            raise ValueError("Demo must embed its assets")
        if tag == "link" and attributes.get("href"):
            raise ValueError("Demo must embed its styles and icons")


def build():
    source = ROOT / "web" / "BlackBox-Demo.html"
    if source.is_symlink():
        raise ValueError("Expected a regular demo file")
    html = source.read_text()
    DemoParser().feed(html)
    for required in ("connect-src 'none'", 'id="holdoutView"', 'id="simulationView"'):
        if required not in html:
            raise ValueError("Unexpected demo format")
    for marker in ("SUBQ_API_KEY", "ELEVENLABS_API_KEY", "/Users/", "api.subq.ai"):
        if marker in html:
            raise ValueError("Unexpected private or provider data")
    if DESTINATION.is_symlink():
        raise ValueError("Expected a regular output directory")
    if DESTINATION.exists():
        shutil.rmtree(DESTINATION)
    DESTINATION.mkdir()
    (DESTINATION / "index.html").write_text(html)
    (DESTINATION / ".nojekyll").touch()
    print("Packaged index.html and .nojekyll")


if __name__ == "__main__":
    build()
