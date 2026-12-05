import importlib.util
from pathlib import Path
import unittest

path = Path(__file__).resolve().parents[2] / "scripts/count-core-product-loc.py"
spec = importlib.util.spec_from_file_location("count_core", path)
counter = importlib.util.module_from_spec(spec)
spec.loader.exec_module(counter)


class CoreScopeTest(unittest.TestCase):
    def test_scope_is_not_an_extension_allowlist(self):
        self.assertEqual(counter.module("src/assets/themeTokens.js"), "assets")
        self.assertEqual(counter.module("src/renderer/shader.wgsl"), "renderer")
        self.assertEqual(counter.module("src/assets/custom/connector.svg"), "assets")
        self.assertEqual(counter.module("src/assets/HLD-Architecture/authored.svg"), "assets")

    def test_audited_external_and_nonproduction_inputs_are_excluded(self):
        for path in (
            "src/assets/AWS-Asset-Package_02062024/thing.svg",
            "src/generated-parser/generated.js",
            "src/parser/CONTEXT.md",
            "src/parser/internal.test.wgsl",
        ):
            with self.subTest(path=path):
                self.assertIsNone(counter.module(path))

    def test_physical_lines_are_partitioned(self):
        text = b'// why\nconst x = "/*"; // why\n\n/* explanation\n * detail\n */ const y = 0;\n'
        self.assertEqual(counter.line_breakdown("src/test.ts", text), (6, 2, 3, 1))
        self.assertEqual(
            counter.line_breakdown("src/icon.svg", b"<svg>\n<!-- comment -->\n</svg>"),
            (3, 2, 1, 0),
        )

    def test_comment_only_lines_inside_html_and_jsx(self):
        html = b"<script>\n// why\ndoWork();\n</script>\n<style>\n/* why */\n</style>\n"
        jsx = b"<div>\n  {/* why\n     still why */}\n  <span>Visible</span>\n</div>\n"
        self.assertEqual(counter.line_breakdown("index.html", html), (7, 5, 2, 0))
        self.assertEqual(counter.line_breakdown("src/View.tsx", jsx), (5, 3, 2, 0))
