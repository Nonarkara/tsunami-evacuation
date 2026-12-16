import runpy
import unittest
from pathlib import Path

try:
    from shapely.geometry import LineString, MultiLineString, box
except ImportError:
    LineString = None


@unittest.skipIf(LineString is None, "Offline contour preparation requires Shapely")
class ContourPreparationTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.script = runpy.run_path(str(Path(__file__).with_name("prepare-contours.py")))

    def test_signed_source_elevation_and_malformed_attributes(self):
        read = self.script["elevation"]
        self.assertEqual(read("-10 m", "-10 m"), -10)
        self.assertEqual(read("10 m", "10 m"), 10)
        for name, attribute in [("10 m", "0 m"), ("10 m", None), ("15 m", "15 m"), ("10", "10")]:
            with self.assertRaises(ValueError):
                read(name, attribute)

    def test_clip_preserves_parts_and_lines_crossing_with_no_interior_vertex(self):
        source = MultiLineString([[(-1, 0.25), (2, 0.25)], [(-1, 0.75), (2, 0.75)]])
        parts = list(self.script["line_parts"](source.intersection(box(0, 0, 1, 1))))
        self.assertEqual([list(p.coords) for p in parts],
                         [[(0, 0.25), (1, 0.25)], [(0, 0.75), (1, 0.75)]])
