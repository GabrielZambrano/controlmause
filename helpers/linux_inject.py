"""Inyección X11. KEY recibe keycodes XKB evdev ya traducidos por Node."""
import os
import signal
import sys


def check_session(env):
    session = env.get("XDG_SESSION_TYPE", "").lower()
    if session == "wayland" or env.get("WAYLAND_DISPLAY"):
        raise RuntimeError("Wayland y XWayland no son compatibles. Inicia una sesión X11.")
    if session not in ("", "x11") or not env.get("DISPLAY"):
        raise RuntimeError("Se requiere una sesión X11 con DISPLAY.")


def run(lines, emit, flush, width, height):
    held = {}

    def change(kind, code, down):
        item = (kind, code)
        if down:
            if item in held:
                return
            held[item] = None
        elif item not in held:
            return
        emit(kind, code, down)
        if not down:
            del held[item]

    def reset():
        for kind, code in reversed(list(held)):
            change(kind, code, False)
        flush()

    buttons = {"L": 1, "M": 2, "R": 3}
    try:
        for line in lines:
            parts = line.split()
            if parts == ["QUIT"]:
                break
            if parts == ["RESET"]:
                reset()
                continue
            if len(parts) != 3:
                continue
            op, a, b = parts
            if op == "BTN" and a in buttons and b in ("D", "U"):
                change(op, buttons[a], b == "D")
            elif op == "KEY" and a.isdecimal() and len(a) <= 3 and b in ("D", "U"):
                if 8 <= int(a) <= 255:
                    change(op, int(a), b == "D")
            elif op in ("MOVE", "WHEEL"):
                try:
                    first, second = int(a), int(b)
                except ValueError:
                    continue
                if op == "MOVE":
                    emit(op, max(0, min(width - 1, first)), max(0, min(height - 1, second)))
                else:
                    for delta, button in ((first, 4 if first > 0 else 5),
                                          (second, 6 if second > 0 else 7)):
                        for _ in range(min(abs(delta), 100)):
                            change("BTN", button, True)
                            change("BTN", button, False)
            flush()
    finally:
        reset()


def main():
    check_session(os.environ)
    from Xlib import X, display
    from Xlib.ext import xtest

    connection = display.Display()
    try:
        if not connection.has_extension("XTEST"):
            raise RuntimeError("El servidor X11 no ofrece XTEST.")
        root = connection.screen().root
        geometry = root.get_geometry()
        width, height = geometry.width, geometry.height
        if not (0 < width <= 32768 and 0 < height <= 32768):
            raise RuntimeError("Dimensiones fuera del rango de coordenadas XTEST.")

        def emit(kind, a, b):
            if kind == "MOVE":
                xtest.fake_input(connection, X.MotionNotify, root=root.id, x=a, y=b)
            else:
                if kind == "KEY":
                    event = X.KeyPress if b else X.KeyRelease
                else:
                    event = X.ButtonPress if b else X.ButtonRelease
                xtest.fake_input(connection, event, detail=a)

        def stop(*_):
            raise SystemExit(0)

        signal.signal(signal.SIGTERM, stop)
        signal.signal(signal.SIGINT, stop)
        print(f"READY {width} {height}", flush=True)
        run(sys.stdin, emit, connection.flush, width, height)
    finally:
        connection.close()


if __name__ == "__main__":
    try:
        main()
    except ImportError as error:
        sys.exit(f"Se requiere python-xlib para python3: {error}")
    except Exception as error:
        sys.exit(f"Error del cliente X11 (revisa DISPLAY y permisos): {error}")
