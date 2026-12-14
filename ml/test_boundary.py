import ast
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


def imports(folder: str):
    for path in sorted((ROOT / folder).glob("*.py")):
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
            if isinstance(node, ast.Import):
                names = [alias.name for alias in node.names]
            elif isinstance(node, ast.ImportFrom):
                names = [f"{node.module}.{alias.name}" if node.module in ("ml", "scripts", "backend")
                         else node.module or "." for alias in node.names]
            else:
                continue
            for name in names:
                yield path.name, node, name


class BoundaryTest(unittest.TestCase):
    def test_ml_does_not_depend_on_backend_or_scripts(self):
        found = [(file, name) for file, _, name in imports("ml")
                 if name.split(".")[0] in ("backend", "scripts")]
        self.assertEqual(found, [])

    def test_backend_takes_only_the_replay_tool_from_scripts(self):
        found = [(file, name) for file, _, name in imports("backend")
                 if name.split(".")[0] == "scripts"
                 and not (file.startswith("test_") and name == "scripts.replay_ndtp")]
        self.assertEqual(found, [])

    def test_ml_is_used_only_through_its_interface(self):
        found = [(folder, file, name) for folder in ("backend", "scripts")
                 for file, node, name in imports(folder)
                 if name.split(".")[0] == "ml"
                 and not (isinstance(node, ast.ImportFrom) and node.module == "ml")]
        self.assertEqual(found, [])


if __name__ == "__main__":
    unittest.main()
