"""Exercise literal protection without downloading a translation model."""
import re
import unittest

from translate import PROTECT, mask, restore, validate


class LiteralTests(unittest.TestCase):
    def test_shortcuts_and_existing_slots_can_move_together(self):
        original = "Press Ctrl/Cmd+Shift+Z, then Shift+F10 in [2]."
        masked, literals = mask(original)
        self.assertEqual(masked, "Press [3], then [4] in [2].")
        self.assertEqual(
            restore(original, masked, literals, "[2] で [3]、次に [4] を押します。"),
            "[2] で Ctrl/Cmd+Shift+Z、次に Shift+F10 を押します。",
        )
        self.assertEqual(restore(original, masked, literals, "[2] [3] [3]"), "")
        self.assertFalse(validate("Press Ctrl+K.", "Ctrl+Key"))
        self.assertFalse(validate("Press Ctrl+K.", "Ctrl+K Ctrl+K"))
        self.assertFalse(validate("Close.", "Ctrl+W"))

    def test_nested_records_keep_fields_without_swallowing_neighbors(self):
        first = "{version:1,items:[{id,entries:[{hostId,name,tooltip?}]}]}"
        second = "{action:apply|cancel,restartRequested,changes}"
        original = "Returns " + first + "," + second + "."
        masked, literals = mask(original)
        self.assertEqual(masked, "Returns [1],[2].")
        self.assertEqual(restore(original, masked, literals, "[2] [1]"), second + " " + first)
        self.assertFalse(validate(original, original.replace("hostId", "hôte")))
        self.assertFalse(validate(original, original.replace(second, first)))
        self.assertFalse(validate("Returns {home,path}.", "Renvoie {home,chemin}."))

    def test_retry_splits_keep_each_literal_whole(self):
        original = "Use Ctrl+Alt+Home and [1] to read {hostId,route:{proxy,jumpHosts}}."
        self.assertEqual(
            re.split("(" + PROTECT.pattern + ")", original),
            ["Use ", "Ctrl+Alt+Home", " and ", "[1]", " to read ", "{hostId,route:{proxy,jumpHosts}}", "."],
        )


if __name__ == "__main__":
    unittest.main()
