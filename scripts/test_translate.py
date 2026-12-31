"""Exercise literal protection without downloading a translation model."""
import re
import unittest

from translate import PROTECT, mask, restore, validate


class LiteralTests(unittest.TestCase):
    def test_direction_and_function_keys_survive_translation_and_cache_reuse(self):
        original = "Use ↑ and ↓ to select [1], then press F10."
        masked, literals = mask(original)
        self.assertEqual(masked, "Use [2] and [3] to select [1], then press [4].")
        self.assertEqual(
            restore(original, masked, literals, "[2] と [3] で [1] を選び、[4] を押します。"),
            "↑ と ↓ で [1] を選び、F10 を押します。",
        )
        for wrong in ("↓ と ↓ [1] F10", "↑ と ↓ [1] F1", "↑ と ↓ [1] 10"):
            self.assertFalse(validate(original, wrong))
        self.assertFalse(validate("Use ← and →.", "← を使います。"))
        self.assertFalse(validate("Press ↑ twice.", "↓ を 2 回押します。"))
        self.assertTrue(validate("Choose Settings → Hosts.", "設定からホストを選びます。"))
        self.assertTrue(validate("Press F1.", "F1キーを押します。"))
        self.assertEqual(mask("Use Ctrl+↑ or Shift+F10.")[0], "Use [1] or [2].")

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
