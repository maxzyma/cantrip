import unittest

from dictionary_state import split_state, with_state


class DictionaryState(unittest.TestCase):
    def test_no_metadata_without_deletions(self):
        text = "# Words\n\n## One\n"
        self.assertEqual(with_state(text, []), text)
        self.assertEqual(split_state(text), ([], text, False))

    def test_deleted_names_stay_in_this_file(self):
        body = "# 词典\r\n\r\n"
        names = [["例", "Example", "a-->b"]]
        text = with_state(body, names, True)
        self.assertEqual(text.count("-->"), 1)
        self.assertEqual(split_state(text), (names, body, True))
        self.assertEqual(split_state(with_state(body, names)), (names, body, False))
        for damaged in (text + "!", text.replace("\r\n", "\n")):
            with self.assertRaises(ValueError):
                split_state(damaged)

    def test_a_moved_marker_never_hides_deletions(self):
        for prefix in ("# Title\n", "\ufeff"):
            with self.assertRaises(ValueError):
                split_state(prefix + with_state("## Alpha\n", [["Old"]]))

    def test_bad_state_cannot_authorize_a_write(self):
        for payload in ('{', '{}', '{"removed":[[]]}', '{"removed":["x"]}',
                        '{"removed":[[" "]]}', '{"removed":[],"empty":false}'):
            with self.assertRaises(ValueError):
                split_state(f"<!-- cantrip:{payload} -->\n# Words\n")


if __name__ == "__main__":
    unittest.main()
