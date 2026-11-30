#!/usr/bin/env python3
"""Verify the built MEDSI catalog without network access or third-party packages.

Run after build-catalog.cjs:
    python3 source/verify-static.py
    python3 source/verify-static.py --index /path/to/build/index.html

Product and filter counts come from catalog-data.json and embedded metadata;
there is no fixed catalog size. The workshop currently covers FDM, LCD and
resin casting. This script reads files only and exits nonzero on an error.
"""

import argparse
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import sys
from urllib.parse import unquote, urlsplit
import xml.etree.ElementTree as ET


VOID_ELEMENTS = {
    "area", "base", "br", "col", "embed", "hr", "img", "input", "link",
    "meta", "param", "source", "track", "wbr",
}
TECHNOLOGY_LABELS = {
    "FDM": "FDM-печать",
    "LCD": "LCD-печать",
    "Литьё": "Литьё смолы",
    "Силикон": "Литьё силикона",
    "Лазер": "Лазерная резка",
    "FDM + лазер": "FDM + лазер",
}
WORKSHOP_LABEL = "Ёлочные игрушки мастерской"
WORKSHOP_TECHNOLOGIES = {"FDM", "LCD", "Литьё"}
IMAGE_SUFFIXES = {".svg", ".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"}


@dataclass
class Element:
    tag: str
    attrs: dict
    line: int
    children: list = field(default_factory=list)

    def text(self):
        return "".join(child.text() if isinstance(child, Element) else child
                       for child in self.children)

    def descendants(self):
        for child in self.children:
            if isinstance(child, Element):
                yield child
                yield from child.descendants()

    def has_class(self, name):
        return name in (self.attrs.get("class") or "").split()


class CatalogHTML(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.elements = []
        self.ids = defaultdict(list)
        self.stack = []

    def handle_starttag(self, tag, attrs):
        element = Element(tag, dict(attrs), self.getpos()[0])
        self.elements.append(element)
        if self.stack:
            self.stack[-1].children.append(element)
        identifier = element.attrs.get("id")
        if identifier is not None:
            self.ids[identifier].append(element)
        if tag not in VOID_ELEMENTS:
            self.stack.append(element)

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        self.handle_endtag(tag)

    def handle_endtag(self, tag):
        for index in range(len(self.stack) - 1, -1, -1):
            if self.stack[index].tag == tag:
                del self.stack[index:]
                break

    def handle_data(self, data):
        if self.stack:
            self.stack[-1].children.append(data)


@dataclass
class Report:
    errors: list = field(default_factory=list)
    images: set = field(default_factory=set)
    svg_count: int = 0
    anchors: int = 0
    products: int = 0
    workshop: int = 0

    def error(self, message, element=None):
        prefix = "line {}: ".format(element.line) if element else ""
        self.errors.append(prefix + message)


def parse_json(text):
    def unique_object(pairs):
        result = {}
        for key, value in pairs:
            if key in result:
                raise ValueError("duplicate JSON key {!r}".format(key))
            result[key] = value
        return result

    def invalid_constant(value):
        raise ValueError("invalid JSON constant " + value)

    return json.loads(text, object_pairs_hook=unique_object,
                      parse_constant=invalid_constant)


def local_file(url, index_path, report, label, element=None, *,
               site_root=None, allow_directory=False):
    """Resolve a site-relative URL; never fetch or accept remote image assets."""
    site_root = Path(site_root or index_path.parent).resolve()
    if not isinstance(url, str) or not url.strip():
        report.error(label + " is empty or missing", element)
        return None
    try:
        parsed = urlsplit(url)
    except ValueError as error:
        report.error(label + " has an invalid URL: " + str(error), element)
        return None
    if parsed.scheme or parsed.netloc or not parsed.path:
        report.error(label + " must point to a local file: " + repr(url), element)
        return None
    if parsed.path.startswith("/"):
        report.error(label + " must be relative to the catalog: " + repr(url), element)
        return None
    path = (index_path.parent / unquote(parsed.path)).resolve()
    # Directory navigation is valid for links, but never for an image src.
    if allow_directory and path.is_dir():
        path = (path / "index.html").resolve()
    try:
        path.relative_to(site_root)
    except ValueError:
        report.error(label + " points outside the built site: " + repr(url), element)
        return None
    try:
        if not path.is_file():
            report.error(label + " does not exist: " + repr(url), element)
            return None
        if path.stat().st_size == 0:
            report.error(label + " is an empty file: " + repr(url), element)
            return None
    except OSError as error:
        report.error(label + " cannot be read: " + str(error), element)
        return None
    return path


def embedded_json(document, identifier, report):
    matches = document.ids.get(identifier, [])
    if len(matches) != 1 or matches[0].tag != "script":
        report.error("expected one <script id={!r}>".format(identifier))
        return None
    script = matches[0]
    if script.attrs.get("type") != "application/json":
        report.error(identifier + " must use type=application/json", script)
    try:
        return parse_json(script.text())
    except (ValueError, TypeError) as error:
        report.error(identifier + " is invalid JSON: " + str(error), script)
        return None


def expected_image(row):
    if row[2] == "Экспериментальная":
        return "images/" + row[8] + ".svg"
    key = row[7]
    return "images/" + key + ("" if Path(key).suffix else ".jpg")


def verify_html(html, index_path, source_data, *, site_root=None, catalog=True):
    """Return diagnostics for HTML and its local assets, without changing files."""
    index_path = Path(index_path).resolve()
    site_root = Path(site_root or index_path.parent).resolve()
    report = Report()
    document = CatalogHTML()
    document.feed(html)
    document.close()

    for identifier, elements in document.ids.items():
        if not identifier.strip():
            report.error("empty id attribute", elements[0])
        if len(elements) > 1:
            report.error("duplicate id {!r} on lines {}".format(
                identifier, ", ".join(str(element.line) for element in elements)))

    # '#' intentionally means the top of the page and needs no named target.
    other_documents = {}
    for element in document.elements:
        if element.tag != "a":
            continue
        href = element.attrs.get("href") or ""
        try:
            target = urlsplit(href)
        except ValueError as error:
            report.error("invalid anchor URL: " + str(error), element)
            continue
        if target.scheme or target.netloc:
            continue
        path = index_path
        if target.path:
            path = local_file(href, index_path, report, "local link", element,
                              site_root=site_root, allow_directory=True)
            if path is None:
                continue
        if not target.fragment:
            continue
        report.anchors += 1
        identifier = unquote(target.fragment)
        target_document = document
        if path != index_path:
            if path not in other_documents:
                try:
                    parsed_document = CatalogHTML()
                    parsed_document.feed(path.read_text(encoding="utf-8"))
                    parsed_document.close()
                    other_documents[path] = parsed_document
                except (OSError, UnicodeError) as error:
                    report.error("cannot read local anchor target: " + str(error), element)
                    other_documents[path] = None
            target_document = other_documents[path]
        if target_document is not None and identifier not in target_document.ids:
            report.error("local anchor has no target: " + repr(href), element)

    for element in document.elements:
        if element.tag == "img":
            if "alt" not in element.attrs or element.attrs["alt"] is None:
                report.error("<img> is missing its alt attribute", element)
            path = local_file(element.attrs.get("src"), index_path, report,
                              "<img> src", element, site_root=site_root)
            if path:
                report.images.add(path)
        # Include alternate views and full-size images, not just initial <img>s.
        for attribute in (["data-view"] if "data-view" in element.attrs else []):
            path = local_file(element.attrs[attribute], index_path, report,
                              attribute, element, site_root=site_root)
            if path:
                report.images.add(path)
        if element.tag == "a" and "data-zoom" in element.attrs:
            path = local_file(element.attrs.get("href"), index_path, report,
                              "zoom image", element, site_root=site_root)
            if path:
                report.images.add(path)

    # Also check unused image assets, which may become selected views later.
    image_directory = index_path.parent / "images"
    if image_directory.is_dir():
        for path in image_directory.rglob("*"):
            if path.is_file() and path.suffix.lower() in IMAGE_SUFFIXES:
                report.images.add(path.resolve())
    for path in sorted(report.images):
        try:
            if path.stat().st_size == 0:
                report.error("empty image file: " + str(path.relative_to(site_root)))
            if path.suffix.lower() == ".svg":
                root = ET.parse(path).getroot()
                if root.tag != "{http://www.w3.org/2000/svg}svg":
                    report.error("SVG has no namespaced <svg> root: " + path.name)
                report.svg_count += 1
        except (OSError, ET.ParseError) as error:
            report.error("invalid image {}: {}".format(path.name, error))

    if not catalog:
        return report

    data = embedded_json(document, "catalog-data", report)
    metadata = embedded_json(document, "product-meta", report)
    if data != source_data:
        report.error("embedded catalog-data differs from source/catalog-data.json; rebuild the site")
    if not isinstance(data, list) or not data:
        report.error("catalog-data must be a nonempty array")
        return report
    if not isinstance(metadata, dict):
        report.error("product-meta must be a JSON object")
        return report

    rows = {}
    for index, row in enumerate(data):
        if not isinstance(row, list) or len(row) < 9:
            report.error("catalog row {} needs at least nine fields".format(index))
            continue
        if any(not isinstance(row[field], str) or not row[field].strip()
               for field in (0, 1, 2, 5, 6, 7, 8)):
            report.error("catalog row {} has an empty or invalid text field".format(index))
            continue
        sku = row[8]
        if sku in rows:
            report.error("duplicate catalog SKU: " + sku)
        rows[sku] = (index, row)
    report.products = len(rows)
    if set(metadata) != set(rows):
        report.error("product-meta keys differ from catalog SKUs (missing: {}; extra: {})".format(
            ", ".join(sorted(set(rows) - set(metadata))) or "none",
            ", ".join(sorted(set(metadata) - set(rows))) or "none"))

    cards = [element for element in document.elements
             if element.tag == "article" and element.has_class("card")]
    expected_ids = {"product-" + sku for sku in rows}
    actual_ids = {card.attrs.get("id") for card in cards}
    if len(cards) != len(data) or actual_ids != expected_ids:
        report.error("catalog cards do not match data: {} articles for {} rows".format(
            len(cards), len(data)))

    for sku, (index, row) in rows.items():
        meta = metadata.get(sku)
        if not isinstance(meta, dict):
            report.error("missing or invalid product-meta for " + sku)
            continue
        material = TECHNOLOGY_LABELS.get(row[1], row[1])
        if meta.get("material") != material:
            report.error("{} material label contradicts catalog technology {!r}".format(sku, row[1]))
        if meta.get("collectionLabel") != row[2]:
            report.error(sku + " collection label contradicts catalog data")
        if not isinstance(meta.get("stage"), str) or not meta["stage"].strip():
            report.error(sku + " has no image-stage label")
        if not isinstance(meta.get("workshop"), bool):
            report.error(sku + " workshop flag must be a boolean")
        elif meta["workshop"]:
            report.workshop += 1
            if row[1] not in WORKSHOP_TECHNOLOGIES:
                report.error(sku + " workshop technology must be FDM, LCD or resin casting")

        matches = document.ids.get("product-" + sku, [])
        if len(matches) != 1 or matches[0].tag != "article":
            report.error("expected one product article for " + sku)
            continue
        card = matches[0]
        if card.attrs.get("data-id") != str(index):
            report.error(sku + " data-id differs from the catalog row index", card)
        descendants = list(card.descendants())
        images = [element for element in descendants if element.tag == "img"]
        if not images:
            report.error(sku + " article has no image", card)
        else:
            if not (images[0].attrs.get("alt") or "").strip():
                report.error(sku + " product image needs descriptive alt text", images[0])
            expected = local_file(expected_image(row), index_path, report, sku + " catalog image")
            actual = local_file(images[0].attrs.get("src"), index_path, report,
                                sku + " article image", images[0])
            if expected and actual and expected != actual:
                report.error(sku + " article image differs from its catalog image", images[0])
        titles = [element for element in descendants
                  if element.attrs.get("id") == "title-" + sku]
        if len(titles) != 1 or titles[0].text().strip() != row[0]:
            report.error(sku + " article title differs from the catalog name", card)
        badges = [element for element in descendants if element.has_class("picture-kind")]
        if len(badges) != 1 or badges[0].text().strip() != meta.get("stage"):
            report.error(sku + " image badge differs from product-meta.stage", card)
        card_metadata = [element for element in descendants if element.has_class("card-meta")]
        labels = [element.text().strip() for block in card_metadata
                  for element in block.descendants() if element.tag == "span"]
        if material not in labels:
            report.error(sku + " article has an inconsistent technology label", card)

    counts = Counter(row[2] for _, row in rows.values())
    counts["Все"] = len(data)
    counts[WORKSHOP_LABEL] = report.workshop
    selectors = document.ids.get("collection", [])
    if len(selectors) != 1 or selectors[0].tag != "select":
        report.error("expected one collection filter")
    else:
        options = [element for element in selectors[0].descendants() if element.tag == "option"]
        option_values = [option.attrs.get("value") for option in options]
        for value, expected in counts.items():
            matching = [option for option in options if option.attrs.get("value") == value]
            if len(matching) != 1:
                report.error("collection filter needs one option for " + value)
                continue
            count = re.search(r"(?:^|\D)(\d+)\s*$", matching[0].text())
            if not count or int(count.group(1)) != expected:
                report.error("{} filter count must be {}".format(value, expected), matching[0])
        for value in option_values:
            if value not in counts:
                report.error("collection filter has an unknown option: " + repr(value))

    for identifier, expected in (("count", len(data)), ("all", len(data)),
                                 ("withImages", sum(row[2] != "Экспериментальная"
                                                    for _, row in rows.values()))):
        elements = document.ids.get(identifier, [])
        count = re.search(r"(?:^|\D)(\d+)\s*$", elements[0].text()) if len(elements) == 1 else None
        if not count or int(count.group(1)) != expected:
            report.error("#{} count must be {}".format(identifier, expected))

    # This generated page has ordinary markup and downloads, not catalog JSON.
    models_page = site_root / "models" / "index.html"
    if models_page.is_file():
        try:
            models_report = verify_html(models_page.read_text(encoding="utf-8"),
                                        models_page, None, site_root=site_root,
                                        catalog=False)
            report.errors.extend("models/index.html: " + error
                                 for error in models_report.errors)
            report.anchors += models_report.anchors
            report.images.update(models_report.images)
            report.svg_count = sum(path.suffix.lower() == ".svg" for path in report.images)
        except (OSError, UnicodeError) as error:
            report.error("cannot read models/index.html: " + str(error))
    return report


def main():
    source_directory = Path(__file__).resolve().parent
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--index", type=Path, default=source_directory.parent / "index.html",
                        help="built index.html (default: ../index.html)")
    parser.add_argument("--data", type=Path, default=source_directory / "catalog-data.json",
                        help="source catalog-data.json")
    args = parser.parse_args()
    try:
        source_data = parse_json(args.data.read_text(encoding="utf-8"))
        report = verify_html(args.index.read_text(encoding="utf-8"), args.index, source_data)
    except (OSError, UnicodeError, ValueError) as error:
        print("FAIL: " + str(error), file=sys.stderr)
        return 1
    if report.errors:
        print("FAIL: {} static catalog error(s):".format(len(report.errors)), file=sys.stderr)
        for error in report.errors:
            print("  - " + error, file=sys.stderr)
        return 1
    print("PASS: {} products; {} workshop items; {} local images; {} valid SVGs; "
          "{} local anchors; catalog data and labels match.".format(
              report.products, report.workshop, len(report.images), report.svg_count, report.anchors))
    return 0


if __name__ == "__main__":
    sys.exit(main())
