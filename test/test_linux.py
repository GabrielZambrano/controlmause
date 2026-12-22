import unittest
from helpers.linux_inject import check_session, run


class LinuxTest(unittest.TestCase):
    def test_session(self):
        check_session({"XDG_SESSION_TYPE": "x11", "DISPLAY": ":0"})
        for env in ({}, {"DISPLAY": ":0", "WAYLAND_DISPLAY": "wayland-0"},
                    {"DISPLAY": ":0", "XDG_SESSION_TYPE": "wayland"}):
            with self.assertRaises(RuntimeError):
                check_session(env)

    def events(self, lines):
        events = []
        run(lines, lambda *args: events.append(args), lambda: None, 800, 600)
        return events

    def test_drag_and_reset(self):
        self.assertEqual(self.events(["KEY 37 D", "KEY 37 D", "BTN L D", "MOVE -5 900",
                                      "RESET", "RESET", "KEY 37 U"]), [
            ("KEY", 37, True), ("BTN", 1, True), ("MOVE", 0, 599),
            ("BTN", 1, False), ("KEY", 37, False)])

    def test_wheel(self):
        self.assertEqual(self.events(["WHEEL 2 -1", "WHEEL -1 1"]),
                         [("BTN", b, d) for b in (4, 4, 7, 5, 6) for d in (True, False)])
        self.assertEqual(len(self.events(["WHEEL 100000 0"])), 200)

    def test_eof_and_quit(self):
        for tail in ([], ["QUIT", "BTN L D"]):
            self.assertEqual(self.events(["KEY 999 D", "BTN R D", "MOVE x y"] + tail),
                             [("BTN", 3, True), ("BTN", 3, False)])
