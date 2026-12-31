"""The people in the stands: one body for all of them, and what makes each one somebody else (spectator*.py).

A person is a list of closed shapes that is built once for every pose, always with the same points in the same order. So the poses go
into the file as shape keys, and src/view/arenas/crowd.ts mixes them for everybody by numbers, without a skeleton:

    (rest)  sits, hands together    stand  up from the seat      lean  forward, elbows on the knees
    clap    hands in front of the face    arms  up in the air, head back, mouth open

Whatever `arms`, `clap` and `lean` change is the same for somebody who stands, so the upper body only moves with the hips in `stand`.
Metres, -Y looks to the arena, the feet are on the ground at Z=0, the hips over Y=0. The seat is 0.45 high.
"""
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from parts import ART, MODELS, ArenaBuilder, common, fresh  # noqa: E402

sin, cos, pi = math.sin, math.cos, math.pi
POSES = ("sit", "stand", "lean", "clap", "arms")
common.MATERIALS.setdefault("hair", ((0.075, 0.042, 0.024), 0.80, 0.0))
common.MATERIALS.setdefault("linen", ((0.62, 0.56, 0.46), 0.92, 0.0))
FORWARD, UP, SIDE = Vector((0, -1, 0)), Vector((0, 0, 1)), Vector((1, 0, 0))


def shade(tint, k):
    return tuple(min(1.0, c * k) for c in tint) if isinstance(tint, tuple) else (min(1.0, tint * k),) * 3


def mix(a, b, t):
    return a + (b - a) * t


class Person:
    """Usual: a man of 1.75 m in a short tunic. wide: of the body. belly: how far it sticks out. sleeve: how far down the arm, 0 to 1.
    hem: height of it while they stand. dress: tint of the cloth, which gets its colour from each person."""

    def __init__(self, light=False, **more):
        self.light = light
        self.tall, self.wide, self.belly, self.bust, self.shoulder = 1.0, 1.0, 0.0, 0.0, 0.19
        self.sleeve, self.hem, self.dress, self.under = 0.45, 0.42, (1.0, 1.0, 1.0), "cloth"
        self.belt, self.folds, self.slouch = True, 0.15, 8
        self.skin, self.hair, self.hair_mat = (1.0, 0.96, 0.92), (1.0, 1.0, 1.0), "hair"
        self.cut, self.beard, self.head = "short", 0.0, 1.0
        self.one_arm = False                       # only the right one goes up, the other stays where it is
        self.extras = []                           # functions (person, builder, joints) for hats, cups and cloths
        self.arm = 1.0
        for k, v in more.items():
            setattr(self, k, v)

    # ------------------------------------------------------------ where everything is in a pose

    def joints(self, pose):
        J, up = {}, pose == "stand"
        J["pose"] = pose
        J["hip"] = Vector((0, -0.33, 0.90 * self.tall)) if up else Vector((0, 0, 0.545))
        pitch = {"lean": 31, "arms": -5, "clap": 3}.get(pose, self.slouch)
        J["torso"] = Matrix.Rotation(math.radians(pitch), 3, "X")
        J["head"] = Matrix.Rotation(math.radians({"lean": 6, "arms": -17, "clap": -3}.get(pose, 4)), 3, "X")
        for s in (-1, 1):
            J["knee", s] = Vector((s * 0.09, -0.36, 0.49)) if up else Vector((s * 0.115 * self.wide, -0.43, 0.505))
            J["foot", s] = Vector((s * 0.10, -0.33, 0.075)) if up else Vector((s * 0.12, -0.40, 0.075))
            J["shoulder", s] = self.on(J, (s * self.shoulder, 0.0, 0.445))
            idle = {"lean": ((s * 0.25, 0.20, 0.20), (s * 0.05, 0.37, 0.31)),
                    "clap": ((s * 0.27, 0.15, 0.24), (s * 0.045, 0.33, 0.46))}
            rest = ((s * 0.275, 0.05, 0.17), (s * 0.055, 0.235, 0.085))
            elbow, wrist = idle.get(pose, rest)
            if pose == "arms":
                elbow, wrist = ((s * 0.36, 0.07, 0.62), (s * 0.31, 0.10, 0.88)) if s > 0 or not self.one_arm else rest
                if s < 0 and not self.one_arm:
                    elbow, wrist = (-0.39, 0.04, 0.58), (-0.40, 0.09, 0.84)      # nobody holds up both alike
            if pose == "clap" and self.one_arm and s < 0:
                elbow, wrist = rest
            if self.belly:
                wrist = (wrist[0], wrist[1] + self.belly * 0.55, wrist[2] + self.belly * 0.2)
            wrist = (wrist[0], wrist[1] + 0.009 * s, wrist[2] + 0.007 * s)      # and one hand lies over the other
            J["elbow", s], J["wrist", s] = self.on(J, elbow), self.on(J, wrist)
        J["neck"] = self.on(J, (0, 0.005, 0.50))
        J["skull"] = J["neck"] + J["head"] @ Vector((0, -0.018, 0.135 * mix(1, self.head, 0.5)))
        return J

    def on(self, J, p):
        """A place on the upper body: to the side, forward, up from the hips"""
        x, y, z = p
        # The back bends: what is further up leans more
        return J["hip"] + J["torso"] @ Vector((x * mix(1, self.wide, 0.6), -y, z * mix(1, self.tall, 0.7)))

    # ------------------------------------------------------------ building

    def build(self, name):
        shapes = []
        for pose in POSES:
            b = ArenaBuilder()
            J = self.joints(pose)
            (self.simple if self.light else self.body)(b, J)
            shapes.append(b)
        ob = shapes[0].build(name, sharp=140)
        assert len(ob.data.vertices) == len(shapes[0].verts), "a point that nobody uses"
        ob.shape_key_add(name="sit", from_mix=False)
        for pose, b in zip(POSES[1:], shapes[1:]):
            assert len(b.verts) == len(shapes[0].verts), pose
            key = ob.shape_key_add(name=pose, from_mix=False)
            key.value = 0
            for i, p in enumerate(b.verts):
                key.data[i].co = p
        return ob

    def sheath(self, b, rings, mat, tints):
        """Skin over rings of points, tints: one for each point. Closed at both ends."""
        ids = [[b.v(p) for p in r] for r in rings]
        n = max(len(r) for r in rings)
        for g in range(len(ids) - 1):
            a, c, ta, tc = ids[g], ids[g + 1], tints[g], tints[g + 1]
            for k in range(n):
                m = (k + 1) % n
                at = lambda r, i: r[i % len(r)]
                b.f([at(a, k), at(a, m), at(c, m), at(c, k)], mat[g] if isinstance(mat, list) else mat, [at(ta, k), at(ta, m), at(tc, m), at(tc, k)])
        for r, t, which in ((ids[0], tints[0], 0), (ids[-1], tints[-1], -1)):
            if len(r) > 2:
                b.f(list(r), mat[which] if isinstance(mat, list) else mat, list(t))
        return ids

    def tube(self, b, stations, mat, n, tint, folds=0.0, seed=0.0):
        """Along points: (where, half as wide, half as deep, how bright). Its sides turn with it as little as possible, so it never twists."""
        rings, tints, turn = [], [], None
        for i, (at, wide, deep, k) in enumerate(stations):
            before, after = stations[max(0, i - 1)][0], stations[min(len(stations) - 1, i + 1)][0]
            way = (after - before).normalized()
            turn = (turn @ Vector((0, 0, -1))).rotation_difference(way) @ turn if turn else Vector((0, 0, -1)).rotation_difference(way)
            u, v = turn @ SIDE, turn @ FORWARD
            ring, tone = [], []
            for j in range(n):
                a = 2 * pi * (j + 0.5) / n
                f = folds * (cos(3 * a + seed + i * 0.9) if i else 0)
                ring.append(at + (u * cos(a) * wide + v * sin(a) * deep) * (1 + f))
                tone.append(shade(tint, k * (1 + 2.2 * min(0, f) + 0.5 * max(0, f))))
            rings.append(ring)
            tints.append(tone)
        return self.sheath(b, rings, mat, tints)

    # ------------------------------------------------------------ the whole one

    def body(self, b, J):
        self.robe(b, J, 12)
        for s in (-1, 1):
            self.leg(b, J, s)
            self.limb(b, J, s)
        self.neck(b, J)
        self.face(b, J)
        self.hairs(b, J)
        for extra in self.extras:
            extra(self, b, J)

    def rounds(self):
        """The upper body from the neck down: (height over the hips, half as wide, half as deep, forward, how much folded, how bright)"""
        w, y, u = self.wide, self.belly, self.bust
        out = [(0.525, 0.062, 0.060, 0.00, 0.0, 0.72), (0.505, 0.095 * mix(1, w, 0.4), 0.070, 0.0, 0.1, 0.92), (0.470, 0.158 * mix(1, w, 0.5), 0.092, 0.0, 0.3, 1.0),
               (0.415, 0.186 * mix(1, w, 0.7), 0.112 + u * 0.3, u * 0.25, 0.5, 1.0), (0.335, 0.180 * w, 0.122 + u, y * 0.25 + u * 0.7, 0.8, 0.97),
               (0.235, 0.164 * w, 0.112 + y * 0.6 + u * 0.3, y * 0.7, 1.0, 0.90)]
        if self.belt:                              # the cloth hangs a little over the belt
            return out + [(0.150, 0.168 * w, 0.122 + y, y, 1.2, 0.95), (0.105, 0.152 * w, 0.108 + y * 0.8, y * 0.8, 0.5, 0.45), (0.080, 0.158 * w, 0.114 + y * 0.8, y * 0.8, 0.8, 0.74)]
        return out + [(0.150, 0.168 * w, 0.118 + y, y, 1.1, 0.90), (0.080, 0.172 * w, 0.122 + y * 0.9, y * 0.8, 1.2, 0.86)]

    def lap(self, J):
        """The skirt from the hips on: (middle, which way it hangs in degrees from down to forward, half as wide, half as deep, folds, how bright)"""
        w, long = self.wide, max(0.0, 0.46 - self.hem)
        if J["pose"] == "stand":
            x, y, z = J["hip"]
            low = z - self.hem
            wide, deep = 0.182 * w, 0.140
            return [((0, y - 0.010 + 0.00 - self.belly * 0.4, z + 0.010), 0, 0.178 * w, 0.132 + self.belly * 0.5, 0.8, 0.88), ((0, y - 0.012, z - low * 0.18), 0, wide, deep, 1.1, 0.88),
                    ((0, y - 0.016, z - low * 0.50), 0, wide * 1.05, deep * 1.07, 1.7, 0.84),
                    ((0, y - 0.018, z - low * 0.80), 0, wide * 1.09, deep * 1.12, 2.0, 0.82), ((0, y - 0.02, self.hem), 0, wide * 1.13, deep * 1.17, 2.2, 0.80),
                    ((0, y - 0.02, self.hem + 0.05), 0, wide * 0.85, deep * 0.85, 0, 0.22)]
        hang = 0.505 - 0.11 - long
        return [((0, -0.055 - self.belly * 0.3, 0.556), 42, 0.190 * w, 0.132 + self.belly * 0.4, 0.8, 0.80),
                ((0, -0.290, 0.533), 88, 0.205 * w, 0.093, 1.0, 1.0), ((0, -0.425, 0.518), 72, 0.208 * w, 0.090, 0.8, 1.0),
                ((0, -0.485, 0.455), 18, 0.204 * w, 0.070, 1.3, 0.92), ((0, -0.482, hang), 0, 0.206 * w, 0.074, 2.0, 0.76),
                ((0, -0.478, hang + 0.05), 0, 0.17 * w, 0.05, 0, 0.22)]

    def robe(self, b, J, n):
        rings, tints = [], []

        def add(middle, u, v, wide, deep, fold, k, i):
            ring, tone = [], []
            for j in range(n):
                a = 2 * pi * (j + 0.5) / n
                # Deep folds, not one like the next: three waves that never meet in the same way
                f = self.folds * fold * (0.6 * cos(5 * a + i * 0.25 + self.shoulder * 40) + 0.5 * cos(3 * a - i * 0.5) + 0.75 * (-1) ** j)
                ring.append(middle + u * cos(a) * wide * (1 + f * 0.6) + v * sin(a) * deep * (1 + f))
                tone.append(shade(self.dress, k * (1 + (2.2 if f < 0 else 0.9) * f) * (1 + 0.13 * min(1, fold) * (-1) ** j)))
            rings.append(ring)
            tints.append(tone)
        i = 0
        for z, wide, deep, front, fold, k in self.rounds():
            add(self.on(J, (0, front, z)) , SIDE, J["torso"] @ FORWARD, wide, deep, fold, k, i)
            i += 1
        for middle, way, wide, deep, fold, k in self.lap(J):
            t = math.radians(way)
            add(Vector(middle), SIDE, Vector((0, -cos(t), sin(t))), wide, deep, fold, k, i)
            i += 1
        self.sheath(b, rings, self.under, tints)

    def leg(self, b, J, s):
        knee, foot = J["knee", s], J["foot", s]
        calf = knee.lerp(foot, 0.35) + Vector((0, 0.018, 0))
        self.tube(b, [(knee + Vector((0, 0, 0.02)), 0.052, 0.055, 0.5), (calf, 0.052, 0.056, 0.72), (foot - UP * 0.017, 0.034, 0.038, 0.8)], "skin", 6, self.skin)
        # A sandal: the foot and its sole in one
        x, y, z = foot
        rings = [[(x + s * 0.008 + cx * w, yy, zz) for cx, zz in ((-1, 0.012), (1, 0.012), (0.75, h), (-0.75, h))] for yy, w, h in
                 ((y + 0.055, 0.028, 0.07), (y - 0.03, 0.036, 0.085), (y - 0.125, 0.044, 0.045), (y - 0.175, 0.026, 0.028))]
        tone = [[shade(self.skin, 0.30)] * 2 + [shade(self.skin, 0.85)] * 2] * 4
        self.sheath(b, rings, "skin", tone)

    def limb(self, b, J, s):
        """An arm out of its sleeve, with a hand"""
        S, E, W = J["shoulder", s], J["elbow", s], J["wrist", s]
        fat = mix(1, self.wide, 0.7) * self.arm
        inner = self.on(J, (s * self.shoulder * 0.55, 0.0, 0.425))
        cover = self.sleeve
        at = lambda t: S.lerp(E, t / 0.5) if t < 0.5 else E.lerp(W, (t - 0.5) / 0.5)
        end = at(cover)
        way = (at(min(1, cover + 0.05)) - at(max(0, cover - 0.05))).normalized()
        self.tube(b, [(inner, 0.036 * fat, 0.050 * fat, 0.9), (S.lerp(E, 0.0) - J["torso"] @ Vector((s * 0.030, 0, 0.012)), 0.046 * fat, 0.058 * fat, 1.0), (at(cover * 0.30), 0.056 * fat, 0.062 * fat, 0.98),
                      (end, 0.062 * fat, 0.066 * fat, 0.86), (end - way * 0.03, 0.045, 0.045, 0.3)], self.under, 7, self.dress, folds=self.folds * 1.1, seed=s)
        bare = [(at(cover * 0.8), 0.043, 0.043), (E, 0.041, 0.042), (W, 0.028, 0.030)]
        bare = [p for i, p in enumerate(bare) if i != 1 or cover < 0.44]
        while len(bare) < 3:
            bare.insert(1, (bare[0][0].lerp(W, 0.5), 0.036, 0.036))
        self.tube(b, [(p, w * fat, d * fat, 0.72 if i == 0 else 0.95) for i, (p, w, d) in enumerate(bare)], "skin", 6, self.skin)
        # The hand goes on from the lower arm. Open in the air, together in the lap.
        way = (W - E).normalized()
        if J["pose"] == "clap":
            way = (way + UP * 1.4).normalized()
        if J["pose"] in ("sit", "stand") or (self.one_arm and s < 0):
            way = (way + Vector((-s * 0.7, 0, -0.35))).normalized()
        J["palm", s], J["points", s] = W + way * 0.075, way
        flat = 0.030 if J["pose"] == "arms" else 0.026
        self.tube(b, [(W - way * 0.012, 0.024, 0.024, 0.9), (W + way * 0.045, 0.043, flat, 0.95), (W + way * 0.10, 0.045, flat * 0.8, 0.9), (W + way * 0.165, 0.030, 0.012, 0.8)], "skin", 5, self.skin)
        thumb = way.cross(FORWARD).normalized() * (-s)
        root = W + way * 0.035 + thumb * 0.02
        self.tube(b, [(root, 0.016, 0.016, 0.85), (root + thumb * 0.035 + way * 0.035, 0.015, 0.014, 0.9), (root + thumb * 0.045 + way * 0.075, 0.009, 0.009, 0.85)], "skin", 3, self.skin)

    def neck(self, b, J):
        low, high = J["neck"] - J["torso"] @ Vector((0, 0, 0.038)), J["skull"] + J["head"] @ Vector((0, 0.022, -0.055))
        fat = mix(1, self.wide, 0.8)
        self.tube(b, [(high, 0.046 * fat, 0.048 * fat, 0.55), (low, 0.064 * fat, 0.060 * fat, 0.75)], "skin", 8, self.skin)

    # ------------------------------------------------------------ heads
    # (height over the middle of the head, half as wide, to the front, to the back)
    SKULL = ((-0.118, 0.026, 0.066, -0.020), (-0.098, 0.048, 0.084, 0.012), (-0.066, 0.063, 0.087, 0.050), (-0.028, 0.071, 0.088, 0.078), (0.010, 0.075, 0.086, 0.093),
             (0.040, 0.077, 0.090, 0.098), (0.082, 0.072, 0.078, 0.090), (0.122, 0.036, 0.036, 0.045))

    def on_head(self, J, x, y, z):
        k = 1.17 * self.head
        return J["skull"] + J["head"] @ Vector((x * k * mix(1, self.wide, 0.35), -y * k, z * k))

    def face(self, b, J):
        n, rings, tints = 12, [], []
        shout = J["pose"] == "arms"
        for i, (z, wide, front, back) in enumerate(self.SKULL):
            ring, tone = [], []
            for j in range(n):
                # The first one is in the middle of the face
                a = 2 * pi * j / n
                away = min(j, n - j)
                c, s = cos(a), sin(a)
                x, y, k, up, t = wide * s, (front if c > 0 else back) * c, 1.0, 0.0, self.skin
                # Nose, brows over deep eyes, lips
                if away == 0:
                    y += {2: 0.001, 3: 0.021, 4: 0.010, 5: 0.004}.get(i, 0)
                    k = {2: 0.45, 3: 1.0, 4: 1.0}.get(i, 1.0)
                    if shout and i < 2:
                        up = -0.020
                    if shout and i == 2:
                        y, k = y - 0.018, 0.10
                if away == 1:
                    if i == 2:
                        k = 0.45 if shout else 0.74
                    if i == 3:
                        y += 0.003
                    if i == 4:
                        y, k = y - 0.011, 0.36
                    if i == 5:
                        y, k = y + 0.008, 0.42
                    if shout and i < 2:
                        up = -0.014
                if away == 2 and i in (3, 4):
                    k = 0.92
                if away in (3, 4) and i in (3, 4):  # ears
                    x *= 1.10
                    k = 0.82
                if self.beard and i < 4 and away <= 4 and not (away == 0 and i == 3) and not (i == 3 and away < 3) and not (away == 0 and i == 2):
                    grow = self.beard * (0.030 if i < 2 else 0.016)
                    x, y, t, k = x * (1 + grow * 6), y + grow, None, 1.0
                    if i == 0:
                        up -= self.beard * 0.045
                ring.append(self.on_head(J, x, y, z + up))
                tone.append(shade(self.skin, k * (0.8 if i == 0 else 1)) if t else self.beard_tint(0.85 + 0.3 * (j % 2)))
            rings.append(ring)
            tints.append(tone)
        self.sheath(b, rings, "skin", tints)

    def beard_tint(self, k):
        """Hair in terms of skin, so that a beard grows out of the face without a seam"""
        skin, hair = common.MATERIALS["skin"][0], common.MATERIALS[self.hair_mat][0]
        return tuple(min(1.0, h * t * k / s) for h, t, s in zip(hair, self.hair, skin))

    def cap(self, b, J, mat, tint, grow, line, low, back=0.0, rough=0.0, n=12):
        """Something that covers the head from the line of the hair on. line: how high it begins in front, low: behind.
        What is in front of the line lies within the head, so it is not seen."""
        rings, tints = [], []
        for i, (z, wide, front, behind) in enumerate(self.SKULL[1:3] + self.SKULL[4:]):
            ring, tone = [], []
            for j in range(n):
                a = 2 * pi * j / n
                c, s = cos(a), sin(a)
                starts = mix(low, line, max(0, 0.5 + 0.62 * c) if c > -0.75 else 0)
                inside = z < starts
                g = -0.016 if inside else grow + rough * (0.5 + 0.5 * sin(j * 2.4 + i * 1.9))
                x, y = (wide + g) * s, ((front if c > 0 else behind + (0 if inside else back)) + g) * c
                k = 0.5 if inside else 0.72 + 0.35 * i / 5 + (0.16 * (-1) ** j if rough else 0.08 * (-1) ** j)
                ring.append(self.on_head(J, x, y, z + (0 if inside else grow * i / 5 * 1.3)))
                tone.append(shade(tint, k))
            rings.append(ring)
            tints.append(tone)
        self.sheath(b, rings, mat, tints)

    def hairs(self, b, J):
        # Dark hair is skin of another colour: one material less
        mat, tint = (self.hair_mat, self.hair) if self.hair_mat != "hair" else ("skin", self.beard_tint(1.0))
        cut = {"short": dict(grow=0.013, line=0.070, low=-0.055, rough=0.007), "curls": dict(grow=0.018, line=0.066, low=-0.075, rough=0.022, back=0.01),
               "long": dict(grow=0.018, line=0.075, low=-0.10, back=0.018), "bun": dict(grow=0.013, line=0.074, low=-0.055, back=0.004)}
        if self.cut in cut:
            self.cap(b, J, mat, tint, **cut[self.cut])
        if self.cut == "bun":
            self.ball(b, self.on_head(J, 0, -0.118, 0.055), 0.052, mat, tint)
        if self.cut == "long":                     # down the neck
            at = lambda y, z: self.on_head(J, 0, y, z)
            self.tube(b, [(at(-0.075, 0.0), 0.070, 0.036, 0.8), (at(-0.095, -0.08), 0.075, 0.034, 0.9), (at(-0.098, -0.17), 0.066, 0.028, 0.8), (at(-0.090, -0.25), 0.034, 0.015, 0.7)], mat, 8, tint)
        if self.cut == "ring":                     # bald, only round the back
            rings, tints = [], []
            for z, g in ((-0.05, 0.004), (-0.03, 0.016), (0.02, 0.018), (0.048, 0.003)):
                pts = [(2 * pi * j / 12) for j in range(12)]
                ring = [self.on_head(J, (0.074 + (g if cos(a) < 0.35 else -0.02)) * sin(a), ((0.08 if cos(a) > 0 else 0.092) + (g if cos(a) < 0.35 else -0.03)) * cos(a), z) for a in pts]
                rings.append(ring)
                tints.append([shade(tint, 0.85 + 0.15 * (-1) ** j) for j in range(12)])
            self.sheath(b, rings, mat, tints)

    def ball(self, b, at, r, mat, tint, n=8, flat=1.0):
        rings = [[at + Vector((0, 0, -r * flat))]] + [[at + Vector((r * sin(t) * cos(2 * pi * j / n), r * sin(t) * sin(2 * pi * j / n), -r * flat * cos(t))) for j in range(n)] for t in (pi * 0.28, pi * 0.52, pi * 0.77)] + [[at + Vector((0, 0, r * flat))]]
        self.sheath(b, rings, mat, [[shade(tint, 0.7 + 0.1 * i)] * len(r_) for i, r_ in enumerate(rings)])

    # ------------------------------------------------------------ from far away

    def simple(self, b, J):
        n, all_, laps = 6, self.rounds(), self.lap(J)
        rings, tints = [], []
        for z, wide, deep, front, _, k in (all_[0], all_[2], all_[5]):
            rings.append([self.on(J, (cos(a) * wide * 1.06, front + sin(a) * deep * 1.1, z)) for a in (2 * pi * (j + 0.5) / n for j in range(n))])
            tints.append([shade(self.dress, k * (1 - 0.1 * (j % 2))) for j in range(n)])
        for middle, way, wide, deep, _, k in (laps[0], laps[2], laps[4]):
            t = math.radians(way)
            rings.append([Vector(middle) + SIDE * cos(a) * wide * 1.06 + Vector((0, -cos(t), sin(t))) * sin(a) * deep * 1.1 for a in (2 * pi * (j + 0.5) / n for j in range(n))])
            tints.append([shade(self.dress, k * (1 - 0.14 * (j % 2))) for j in range(n)])
        self.sheath(b, rings, self.under, tints)
        for s in (-1, 1):
            S, E, W = J["shoulder", s], J["elbow", s], J["wrist", s]
            way = (W - E).normalized()
            self.tube(b, [(S.lerp(E, -0.12), 0.062, 0.066, 1.0), (E, 0.052, 0.052, 0.86)], self.under, 4, self.dress)
            self.tube(b, [(E - way * 0.02, 0.040, 0.040, 0.8), (W + way * 0.15, 0.036, 0.030, 0.95)], "skin", 4, self.skin)
        cover = self.cut in ("scarf",)
        rings, tints = [], []
        for i in (0, 2, 5, 7):
            z, wide, front, back = self.SKULL[i]
            rings.append([self.on_head(J, wide * 1.12 * sin(a), (front if cos(a) > 0 else back) * 1.1 * cos(a), z * 1.08) for a in (2 * pi * j / n for j in range(n))])
            tints.append([self.beard_tint(1.0) if i > 5 or (cos(2 * pi * j / n) < 0 and i > 0) else shade(self.skin, 0.6 if i in (0, 5) else 0.95) for j in range(n)])
        if not cover:
            self.sheath(b, rings, "skin", tints)
            return
        self.sheath(b, rings[:3], "skin", tints[:3])
        veil(self, b, J, n=6, few=True)


# ---------------------------------------------------------------- what some of them have

def veil(p, b, J, mat=None, tint=None, n=12, few=False, point=0.0):
    """A cloth over the head that falls on the shoulders, open for the face"""
    mat, tint, rings, tints = mat or p.under, tint or p.dress, [], []
    levels = [(7, 0.020), (6, 0.020), (5, 0.022), (4, 0.025), (3, 0.030), (2, 0.036)]
    for i, g in (levels[0], levels[2], levels[4]) if few else levels:
        z, wide, front, back = p.SKULL[i]
        ring, tone = [], []
        for j in range(n):
            a = 2 * pi * j / n
            c, s = cos(a), sin(a)
            open_ = i < 6 and c > 0.55
            gg = -0.02 if open_ else g
            behind = back + (0.012 + point * max(0, 1 - abs(i - 6) / 3) if c < 0 else 0)
            ring.append(p.on_head(J, (wide + gg) * s, ((front if c > 0 else behind) + gg) * c, z + (g if i > 5 else 0)))
            tone.append(shade(tint, 0.35 if open_ else (0.92 + 0.08 * (-1) ** j) * (1 if i > 3 else 0.85)))
        rings.append(ring)
        tints.append(tone)
    for z, wide, deep, front, k in ((0.555, 0.108, 0.098, 0.012, 0.75), (0.485, 0.178, 0.132, 0.01, 0.95), (0.40, 0.216, 0.150, 0.012, 0.92), (0.39, 0.15, 0.08, 0.01, 0.3)):
        if few and z in (0.555, 0.485, 0.39):
            continue
        ring, tone = [], []
        for j in range(n):
            a = 2 * pi * j / n
            f = 0.05 * cos(4 * a + z * 20) + 0.03 * (-1) ** j
            ring.append(p.on(J, (wide * sin(a) * (1 + f), front + deep * cos(a) * (1 + f), z - (0.05 * max(0, cos(a)) if z == 0.40 else 0))))
            tone.append(shade(tint, k * (1 + 2.5 * min(0, f))))
        rings.append(ring)
        tints.append(tone)
    p.sheath(b, rings, mat, tints)


def toga(p, b, J, mat="linen", tint=(1.0, 1.0, 1.0)):
    """Over the left shoulder, across the chest and round the hips"""
    way = [(-0.13, -0.10, 0.36), (-0.135, -0.03, 0.50), (-0.10, 0.085, 0.475), (-0.02, 0.150, 0.36), (0.085, 0.165, 0.22), (0.165, 0.10, 0.115), (0.185, -0.02, 0.07), (0.10, -0.13, 0.09)]
    rings, tints = [], []
    for i, (x, y, z) in enumerate(way):
        at, nxt, pre = (p.on(J, (q[0] * p.wide, q[1] + p.belly * 0.9 * (q[1] > 0.12), q[2])) for q in (way[i], way[min(i + 1, len(way) - 1)], way[max(0, i - 1)]))
        along = (nxt - pre).normalized()
        out = J["torso"] @ Vector((x * 0.9, -y, 0.12 if i in (1, 2) else 0)).normalized()
        across = along.cross(out).normalized()
        out = across.cross(along).normalized()
        wide = 0.075 if 0 < i < 7 else 0.05
        # Three folds next to each other
        profile = ((-1.0, 0.0), (-0.75, 0.024), (-0.4, 0.008), (-0.1, 0.030), (0.25, 0.010), (0.6, 0.027), (1.0, 0.0), (0.0, -0.03))
        rings.append([at + across * u * wide + out * h for u, h in profile])
        tints.append([shade(tint, k) for k in (0.7, 1.0, 0.55, 1.0, 0.55, 1.0, 0.7, 0.4)])
    p.sheath(b, rings, mat, tints)


def straw_hat(p, b, J):
    n, rings, tints = 12, [], []
    for r, z, k in ((0.070, 0.050, 0.4), (0.200, 0.036, 0.55), (0.206, 0.046, 0.9), (0.094, 0.078, 0.6), (0.088, 0.100, 1.0), (0.070, 0.150, 1.0), (0.025, 0.162, 0.95)):
        rings.append([p.on_head(J, r * sin(2 * pi * j / n), r * cos(2 * pi * j / n), z + (0.016 * cos(4 * pi * j / n) if r > 0.15 else 0)) for j in range(n)])
        tints.append([shade((1.0, 0.92, 0.62), k * (1 - 0.13 * (j % 2))) for j in range(n)])
    p.sheath(b, rings, "bone", tints)


def cup(p, b, J, side=1):
    at, n = J["palm", side] + FORWARD * 0.03, 8
    rings = [[at + Vector((r * cos(2 * pi * j / n), r * sin(2 * pi * j / n), z)) for j in range(n)] for r, z in ((0.030, -0.055), (0.014, -0.035), (0.046, 0.0), (0.052, 0.055), (0.044, 0.050), (0.030, 0.012))]
    p.sheath(b, rings, "bronze", [[shade(1.0, k)] * n for k in (0.7, 0.6, 0.9, 1.0, 0.6, 0.12)])


def waved(p, b, J, side=1, mat="linen", tint=(1.0, 0.72, 0.50)):
    """A cloth in one hand. In the lap it lies there, in front of the face it hangs to one side, in the air it flies to the other."""
    pose, at = J["pose"], J["palm", side]
    way = {"arms": Vector((0.55, -0.15, 0.50)), "clap": Vector((0.45, -0.35, -0.45))}.get(pose, Vector((-0.12, -0.10, -0.42)))
    if pose == "lean":
        way = Vector((0.02, -0.12, -0.40))
    across = {"arms": Vector((-0.30, 0.02, 0.34)), "clap": Vector((0.10, -0.10, 0.25))}.get(pose, Vector((0.22, -0.02, 0.02)))
    rings, tints = [], []
    for i in range(6):
        t = i / 5
        wave = 0.05 * sin(t * 5.5) * (1.4 if pose == "arms" else 0.5)
        off = Vector((0.1, -1, 0.15)) * wave
        middle, half = at + way * t + off, across * (0.10 + 0.52 * t) * 0.9
        thick = Vector((0.0, -0.007, 0.0))
        rings.append([middle - half + thick, middle + off * 0.5 + thick * 2, middle + half + thick, middle + half - thick, middle + off * 0.5 - thick, middle - half - thick])
        k = 0.8 + 0.2 * cos(t * 5.5)
        tints.append([shade(tint, k), shade(tint, k * 0.8), shade(tint, k), shade(tint, k * 0.8), shade(tint, k * 0.7), shade(tint, k * 0.8)])
    p.sheath(b, rings, mat, tints)


def child(p, b, J):
    """On the shoulders: legs down the chest of the one below, hands on the head, and up in the air when everybody shouts"""
    small = Person(tall=0.6, wide=0.92, skin=p.skin, cut="curls", hair=(1.0, 0.8, 0.6), dress=(1.0, 0.86, 0.62), under="linen", head=0.96)
    pose, base = J["pose"], J["neck"] + J["torso"] @ Vector((0, 0.075, 0.0))
    turn = J["torso"].lerp(Matrix.Identity(3), 0.6)
    to = lambda x, y, z: base + turn @ Vector((x, -y, z))
    n, rings, tints = 10, [], []
    for wide, deep, z, k in ((0.040, 0.040, 0.335, 0.7), (0.095, 0.060, 0.305, 1.0), (0.110, 0.078, 0.240, 1.0), (0.104, 0.080, 0.140, 0.85), (0.125, 0.100, 0.050, 0.8), (0.110, 0.080, 0.000, 0.4)):
        rings.append([to(wide * cos(a) * (1 + 0.06 * (-1) ** j), deep * sin(a) * (1 + 0.06 * (-1) ** j), z) for j, a in ((j, 2 * pi * (j + 0.5) / n) for j in range(n))])
        tints.append([shade(small.dress, k * (0.82 + 0.18 * (j % 2))) for j in range(n)])
    small.sheath(b, rings, "linen", tints)
    for s in (-1, 1):
        small.tube(b, [(to(s * 0.075, 0.0, 0.03), 0.050, 0.050, 0.8), (to(s * 0.118, 0.13, 0.025), 0.044, 0.044, 0.95), (to(s * 0.110, 0.165, -0.10), 0.034, 0.036, 0.9), (to(s * 0.105, 0.155, -0.20), 0.026, 0.028, 0.9), (to(s * 0.105, 0.215, -0.225), 0.024, 0.016, 0.6)], "skin", 6, small.skin)
        shoulder = to(s * 0.095, 0, 0.275)
        elbow, hand = (to(s * 0.21, 0.05, 0.37), to(s * 0.20, 0.06, 0.53)) if pose == "arms" else (to(s * 0.15, 0.09, 0.20), to(s * 0.075, 0.135, 0.245))
        small.tube(b, [(shoulder.lerp(elbow, -0.2), 0.036, 0.036, 0.9), (elbow, 0.032, 0.032, 0.9)], "linen", 6, small.dress)
        small.tube(b, [(elbow, 0.024, 0.024, 0.85), (hand, 0.021, 0.021, 0.95), (hand + (hand - elbow).normalized() * 0.06, 0.024, 0.014, 0.9)], "skin", 6, small.skin)
    K = {"pose": pose, "neck": to(0, 0, 0.33), "torso": turn, "head": Matrix.Rotation(math.radians(-14 if pose == "arms" else 8), 3, "X")}
    K["skull"] = K["neck"] + K["head"] @ Vector((0, -0.012, 0.115))
    small.neck(b, K)
    small.face(b, K)
    small.hairs(b, K)


# ---------------------------------------------------------------- the file

def make(name, person, most=1250):
    """What every script ends with. Its poses are packed with it by art/pack.mjs."""
    if os.environ.get("ONLY_SHAPE"):               # for art/arena/_folkLook.py
        return person.build(name)
    fresh()
    person.build(name)
    os.makedirs(os.path.join(MODELS, "arena"), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(MODELS, "arena", name + ".glb"), export_format="GLB", export_yup=True, export_apply=False, export_vertex_color="ACTIVE",
                              export_all_vertex_colors=False, export_animations=False, export_cameras=False, export_lights=False, export_texcoords=False,
                              export_morph=True, export_morph_normal=False, export_try_sparse_sk=False)
    common.check("arena/" + name, most)
    return None
