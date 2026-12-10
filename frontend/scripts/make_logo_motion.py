"""Generates the logo's bounce animation from a small physics simulation.

Run from the repo root:  python3 frontend/scripts/make_logo_motion.py
It rewrites the generated blocks in src/components/Logo.css and public/index.html.

Why simulate instead of hand-writing keyframes: hand-picked keyframes change speed
abruptly between steps, which looks jerky. Here the motion is computed every 1/60 s
(one display frame), so speed changes smoothly:
- the drop falls under gravity and bounces off the arch, losing energy each time
  (coefficient of restitution);
- the arch is a damped spring: every impact pushes it down a little and it springs
  back with a few small, fading wobbles (damped harmonic oscillator);
- the drop squashes on impact and stretches while moving fast (squash and stretch).
"""
import math
import os
import re

ROOT = os.path.join(os.path.dirname(__file__), "..")
FPS = 60

# Geometry, in the logo's 200x200 grid
TIP_H = 66      # drop height incl. outline
ARCH_H = 120    # from the arch top (63) to the feet (183)

# Drop physics (units: drop heights, seconds)
START_Y = -1.25          # starts this far above its resting place
FALL_TIME = 0.34         # time of the first fall
G = 2 * -START_Y / FALL_TIME ** 2
RESTITUTION = 0.38       # share of speed kept after each bounce
REST_SPEED = 0.9         # below this impact speed it stops bouncing

# Arch spring
ARCH_FREQ = 5.2          # wobbles per second
ARCH_DAMPING = 0.32      # 0 = wobbles forever, 1 = no wobble
ARCH_KICK = 0.011        # how hard an impact pushes the arch (fraction of its height per unit speed)


def simulate(extra_hold=0.0):
    """Returns per-frame samples: (drop_y, drop_sx, drop_sy, opacity, arch_sy)."""
    dt = 1 / FPS
    y, v = START_Y, 0.0
    resting = False
    squash = 0.0
    a_x, a_v = 0.0, 0.0  # arch dip (fraction of height) and its speed
    w = 2 * math.pi * ARCH_FREQ
    frames, t, settle_t = [], 0.0, None
    while True:
        if not resting:
            v += G * dt
            y += v * dt
            if y >= 0:
                y = 0.0
                impact = v
                squash = min(1.0, impact / 7.0)
                a_v += ARCH_KICK * impact * w
                v = -impact * RESTITUTION
                if impact * RESTITUTION < REST_SPEED:
                    resting, v = True, 0.0
        # arch: damped spring, semi-implicit Euler
        a_v += (-w * w * a_x - 2 * ARCH_DAMPING * w * a_v) * dt
        a_x += a_v * dt
        squash *= math.exp(-dt / 0.07)
        speed = 0 if resting else abs(v)
        stretch = min(0.08, speed * 0.008)
        sx = 1 + 0.16 * squash - stretch * 0.5
        sy = 1 - 0.2 * squash + stretch
        opacity = min(1.0, (t / 0.08)) if t < 0.08 else 1.0
        # the drop rides on the arch: when the arch dips, the drop goes down with it
        drop_y = y + a_x * ARCH_H / TIP_H
        frames.append((drop_y, sx, sy, opacity, 1 - a_x))
        t += dt
        if resting and settle_t is None and abs(a_x) < 0.0006 and abs(a_v) < 0.01 and squash < 0.01:
            settle_t = t
        if settle_t is not None and t >= settle_t + extra_hold:
            break
    return frames


def pct(i, n):
    return f"{100 * i / n:.2f}%".replace(".00%", "%")


def drop_tf(y, sx, sy):
    return f"translateY({y * 100:.1f}%) scale({sx:.3f},{sy:.3f})"


def keyframes_intro():
    f = simulate()
    n = len(f) - 1
    drop = [f"  {pct(i, n)} {{ opacity: {o:.2f}; transform: {drop_tf(y, sx, sy)}; }}" for i, (y, sx, sy, o, _) in enumerate(f)]
    drop[-1] = "  100% { opacity: 1; transform: none; }"
    arch = [f"  {pct(i, n)} {{ transform: scaleY({a:.4f}); }}" for i, (*_, a) in enumerate(f)]
    arch[-1] = "  100% { transform: none; }"
    return (n / FPS, "@keyframes af-drop {\n" + "\n".join(drop) + "\n}",
            "@keyframes af-arch {\n" + "\n".join(arch) + "\n}")


def keyframes_loop(prefix, total=3.2, drop_start=0.46, exit_at=2.7):
    """One full loading cycle: draw the arch, drop and bounce, hold, lift away."""
    f = simulate()
    sim_t = len(f) / FPS
    total_frames = int(total * FPS)
    start = int(drop_start * FPS)
    exit_f = int(exit_at * FPS)
    drop, arch = [], []
    for i in range(total_frames + 1):
        p = pct(i, total_frames)
        k = i - start
        if k < 0:
            drop.append(f"  {p} {{ opacity: 0; transform: {drop_tf(START_Y, 1, 1)}; }}")
            arch.append(f"  {p} {{ transform: none; }}")
        elif i < exit_f:
            if k < len(f):
                y, sx, sy, o, a = f[k]
                drop.append(f"  {p} {{ opacity: {o:.2f}; transform: {drop_tf(y, sx, sy)}; }}")
                arch.append(f"  {p} {{ transform: scaleY({a:.4f}); }}")
            # after it settles, no keyframes are needed until the exit starts
        else:
            if i == exit_f:
                drop.append(f"  {p} {{ opacity: 1; transform: none; }}")
                arch.append(f"  {p}, 100% {{ transform: none; }}")
                continue
            e = (i - exit_f) / (total_frames - exit_f)
            ease = e * e  # ease-in: lifts away slowly, then faster
            drop.append(f"  {p} {{ opacity: {1 - ease:.2f}; transform: translateY({-40 * ease:.1f}%); }}")
    draw_end_l, draw_start_r, draw_end_r = 0.30 / total, 0.22 / total, 0.52 / total
    legs = (
        f"@keyframes {prefix}-leg {{ 0% {{ stroke-dashoffset: 1; }} {draw_end_l*100:.1f}%, {exit_at/total*100:.1f}% {{ stroke-dashoffset: 0; }} 100% {{ stroke-dashoffset: -1; }} }}\n"
        f"@keyframes {prefix}-leg-r {{ 0%, {draw_start_r*100:.1f}% {{ stroke-dashoffset: 1; }} {draw_end_r*100:.1f}%, {exit_at/total*100:.1f}% {{ stroke-dashoffset: 0; }} 100% {{ stroke-dashoffset: -1; }} }}"
    )
    return (legs + "\n@keyframes " + prefix + "-drop {\n" + "\n".join(drop) + "\n}\n"
            "@keyframes " + prefix + "-arch {\n" + "\n".join(arch) + "\n}")


def replace_block(path, name, body):
    s = open(path).read()
    begin, end = f"/* BEGIN generated: {name} */", f"/* END generated: {name} */"
    block = f"{begin}\n{body}\n{end}"
    if begin in s:
        s = re.sub(re.escape(begin) + r".*?" + re.escape(end), lambda _: block, s, flags=re.S)
    else:
        raise SystemExit(f"marker {begin} missing in {path}")
    open(path, "w").write(s)
    print("updated", os.path.relpath(path, ROOT), name)


def main():
    dur, drop_kf, arch_kf = keyframes_intro()
    print(f"intro bounce lasts {dur:.2f}s")
    css = os.path.join(ROOT, "src", "components", "Logo.css")
    replace_block(css, "intro", f".af-logo {{ --af-bounce: {dur:.2f}s; }}\n{drop_kf}\n{arch_kf}")
    replace_block(css, "loop", keyframes_loop("af-loop"))
    replace_block(os.path.join(ROOT, "public", "index.html"), "boot", keyframes_loop("boot"))


if __name__ == "__main__":
    main()
