"""The bare body of detail.py: torso, head, legs, feet with toes, hands with fingers, on the bones of source/body.glb."""
import math
import bpy
import bmesh
from mathutils import Vector, Quaternion, Matrix

sin, cos, pi = math.sin, math.cos, math.pi


def clamp(x, lo=0.0, hi=1.0):
    return lo if x < lo else (hi if x > hi else x)


def smooth(a, b, x):
    t = clamp((x - a) / (b - a))
    return t * t * (3.0 - 2.0 * t)


def gauss(d, s):
    u = d / s
    return math.exp(-0.5 * u * u)


def bump3(p, c, sx, sy, sz, h):
    dx = (p.x - c[0]) / sx
    dy = (p.y - c[1]) / sy
    dz = (p.z - c[2]) / sz
    d2 = dx * dx + dy * dy + dz * dz
    if d2 > 9.0:
        return 0.0
    return h * math.exp(-0.5 * d2)


# ---------------------------------------------------------------- Exact fingers.ts curl math

FINGER_SPECS = [
    # name, rest joints in fist (right hand, Blender coords), base radius, tip radius, tip extension
    ('index',  [(0.8239, -0.0248, 1.4483), (0.8328, -0.0252, 1.4170), (0.8057, -0.0256, 1.4103)], 0.0105, 0.0071, 0.0180),
    ('middle', [(0.8219, -0.0503, 1.4508), (0.8321, -0.0512, 1.4147), (0.8029, -0.0518, 1.4075)], 0.0109, 0.0073, 0.0190),
    ('ring',   [(0.8159, -0.0778, 1.4507), (0.8257, -0.0776, 1.4161), (0.7982, -0.0773, 1.4094)], 0.0103, 0.0069, 0.0180),
    ('pinky',  [(0.8050, -0.1000, 1.4495), (0.8136, -0.1010, 1.4190), (0.7870, -0.1019, 1.4125)], 0.0091, 0.0061, 0.0160),
    ('thumb',  [(0.7403, -0.0243, 1.4280), (0.7780, -0.0287, 1.4169), (0.8047, -0.0471, 1.4025)], 0.0136, 0.0085, 0.0210),
]


def _gltf_to_b(q):
    return Quaternion((q.w, q.x, -q.z, q.y))


def _around_g(y_deg, z_deg):
    return Quaternion((0, 1, 0), math.radians(y_deg)) @ Quaternion((0, 0, 1), math.radians(z_deg))


_FIST_ANG = (72.0, 92.0, 45.0)
_THUMB_G = [_around_g(-30, 14)]
_THUMB_G.append(_THUMB_G[0] @ _around_g(-34, -10))
_THUMB_G.append(_THUMB_G[1] @ _around_g(-34, 0))


def _finger_straight_and_curl(name, fist_pts):
    p = [Vector(v) for v in fist_pts]
    if name == 'thumb':
        q_s2f = [_gltf_to_b(t) for t in _THUMB_G]
    else:
        acc = 0.0
        q_s2f = []
        for a in _FIST_ANG:
            acc += a
            q_s2f.append(_gltf_to_b(_around_g(0, -acc)))
    s0 = p[0].copy()
    s1 = s0 + q_s2f[0].inverted() @ (p[1] - p[0])
    s2 = s1 + q_s2f[1].inverted() @ (p[2] - p[1])
    return (s0, s1, s2), p, q_s2f


# ---------------------------------------------------------------- Body Builder

class BodyMesh:
    """Clean, watertight, heroically sculpted gladiator body with exact 52-bone skinning."""

    def __init__(self):
        self.verts = []
        self.faces = []
        self.weights = []
        self.vcol_hint = []

    def v(self, p, w, col=(1.0, 1.0, 1.0)):
        self.verts.append(Vector(p))
        self.weights.append(self._norm_w(w))
        self.vcol_hint.append(col)
        return len(self.verts) - 1

    def f(self, idx, mat='skin'):
        if len(set(idx)) >= 3:
            self.faces.append((tuple(idx), mat))

    @staticmethod
    def _norm_w(w):
        items = sorted(((k, float(v)) for k, v in w.items() if v > 1e-4), key=lambda kv: -kv[1])[:4]
        tot = sum(v for _, v in items)
        if tot <= 1e-8:
            return {'pelvis': 1.0}
        return {k: v / tot for k, v in items}

    def loft_rings(self, rings, mat='skin', closed=True):
        n = len(rings[0])
        for r0, r1 in zip(rings, rings[1:]):
            cnt = n if closed else n - 1
            for i in range(cnt):
                j = (i + 1) % n
                m = mat(i, r0, r1) if callable(mat) else mat
                self.f((r0[i], r0[j], r1[j], r1[i]), m)

    # ------------------------------------------------------------ Torso + Pelvis + Neck

    def torso_point(self, z, a):
        """Heroic Roman gladiator torso cross-section at height z, angle a (0=+Y front, pi/2=+X right)."""
        # (z, rx, ry_front, ry_back, y_center)
        prof = [
            (0.865, 0.168, 0.112, 0.144, -0.024),  # hip / glute base
            (0.905, 0.170, 0.114, 0.148, -0.022),  # glute peak
            (0.950, 0.164, 0.112, 0.132, -0.019),  # iliac crest / hip
            (1.000, 0.154, 0.110, 0.114, -0.014),  # belt waist low
            (1.058, 0.146, 0.112, 0.104, -0.008),  # athletic waist narrow
            (1.125, 0.152, 0.118, 0.108, -0.005),  # oblique / lower rib
            (1.205, 0.170, 0.126, 0.118, -0.008),  # mid ribcage V-taper
            (1.285, 0.194, 0.136, 0.132, -0.016),  # lower pec / lat flare
            (1.362, 0.212, 0.144, 0.138, -0.024),  # heroic broad chest
            (1.430, 0.214, 0.134, 0.132, -0.032),  # upper chest / armpit
            (1.495, 0.196, 0.110, 0.114, -0.038),  # broad rounded acromion shelf
            (1.522, 0.128, 0.080, 0.088, -0.035),  # upper trapezius
            (1.544, 0.084, 0.066, 0.074, -0.030),  # smooth neck-trap transition
            (1.568, 0.062, 0.060, 0.066, -0.023),  # mid gladiator neck
            (1.592, 0.056, 0.058, 0.063, -0.017),  # upper neck / throat
        ]
        if z <= prof[0][0]:
            rx, ryf, ryb, yc = prof[0][1:]
        elif z >= prof[-1][0]:
            rx, ryf, ryb, yc = prof[-1][1:]
        else:
            for k in range(len(prof) - 1):
                z0, z1 = prof[k][0], prof[k + 1][0]
                if z0 <= z <= z1:
                    t = (z - z0) / (z1 - z0)
                    t = t * t * (3 - 2 * t)
                    rx  = prof[k][1] + (prof[k + 1][1] - prof[k][1]) * t
                    ryf = prof[k][2] + (prof[k + 1][2] - prof[k][2]) * t
                    ryb = prof[k][3] + (prof[k + 1][3] - prof[k][3]) * t
                    yc  = prof[k][4] + (prof[k + 1][4] - prof[k][4]) * t
                    break

        ca, sa = cos(a), sin(a)
        ry = ryf if ca >= 0 else ryb
        # Athletic superellipse squaring on chest & ribcage
        sq = 0.075 * (sin(2 * a) ** 2) * smooth(1.06, 1.38, z) * (1.0 - smooth(1.45, 1.54, z))
        x = (rx * (1.0 + sq)) * sa
        y = yc + (ry * (1.0 + sq * 0.65)) * ca
        p = Vector((x, y, z))

        ax = abs(x)
        out = Vector((sa, ca, 0.0)).normalized()
        disp = 0.0

        # --- Bold Heroic Torso Musculature (reads clearly under warm low light) ---
        # 1. Broad, square-cut pectorals with crisp under-pec shadow shelf & sternal cleft
        if ca > 0.12 and 1.24 < z < 1.49:
            disp += bump3(Vector((ax, y, z)), (0.092, 0.120, 1.375), 0.068, 0.065, 0.050, 0.026)
            disp -= bump3(Vector((ax, y, z)), (0.088, 0.118, 1.300), 0.072, 0.055, 0.015, 0.012)
            disp -= bump3(Vector((ax, y, z)), (0.000, 0.125, 1.370), 0.016, 0.055, 0.068, 0.015)
            # Deltopectoral groove separating chest from shoulder
            disp -= bump3(Vector((ax, y, z)), (0.168, 0.088, 1.405), 0.018, 0.045, 0.050, 0.007)
        # 2. Clavicle collarbones & suprasternal notch
        if ca > 0.05 and 1.43 < z < 1.54:
            clav_z = 1.472 + 0.016 * smooth(0.025, 0.16, ax)
            disp += bump3(Vector((ax, y, z)), (0.090, 0.070, clav_z), 0.068, 0.050, 0.011, 0.009)
            disp -= bump3(Vector((ax, y, z)), (0.000, 0.075, 1.474), 0.016, 0.040, 0.014, 0.007)
            disp -= bump3(Vector((ax, y, z)), (0.078, 0.046, clav_z + 0.022), 0.055, 0.040, 0.012, 0.007)
        # 3. Sternocleidomastoid V-muscles & throat / Adam's apple
        if z > 1.48 and ca > -0.25:
            scm_x = 0.016 + 0.044 * smooth(1.48, 1.59, z)
            disp += bump3(Vector((ax, y, z)), (scm_x, 0.018, 1.542), 0.014, 0.036, 0.044, 0.0075)
            disp += bump3(Vector((ax, y, z)), (0.000, 0.044, 1.556), 0.010, 0.025, 0.012, 0.004)
        # 4. Sculpted 6-pack rectus abdominis + linea alba + semilunaris + ribcage arch
        if ca > 0.18 and 0.96 < z < 1.31:
            for ab_z, ab_h in ((1.248, 0.0135), (1.174, 0.0145), (1.098, 0.0125), (1.022, 0.0085)):
                disp += bump3(Vector((ax, y, z)), (0.038, 0.106, ab_z), 0.024, 0.050, 0.022, ab_h)
            # Deep central linea alba groove
            disp -= bump3(Vector((ax, y, z)), (0.000, 0.112, 1.150), 0.011, 0.050, 0.125, 0.010)
            # Lateral semilunaris groove beside abs
            disp -= bump3(Vector((ax, y, z)), (0.080, 0.094, 1.140), 0.017, 0.050, 0.115, 0.009)
            # Transverse tendinous grooves between abs
            for tz in (1.210, 1.136, 1.060):
                disp -= bump3(Vector((ax, y, z)), (0.038, 0.110, tz), 0.030, 0.045, 0.009, 0.0045)
        # 5. External obliques, Apollo's belt & serratus anterior
        if 0.96 < z < 1.34 and ax > 0.08:
            disp += bump3(Vector((ax, y, z)), (0.140, 0.024, 1.072), 0.038, 0.062, 0.055, 0.013)
            for sz in (1.225, 1.268, 1.310):
                disp += bump3(Vector((ax, y, z)), (0.162, 0.030, sz), 0.032, 0.045, 0.013, 0.007)
        # 6. Heroic back: deep spine furrow, thick trapezius, scapulae, flaring lats, lumbar erectors
        if ca < -0.10:
            disp -= bump3(Vector((ax, y, z)), (0.000, -0.122, 1.245), 0.018, 0.065, 0.215, 0.018)
            disp += bump3(Vector((ax, y, z)), (0.058, -0.105, 1.468), 0.062, 0.055, 0.052, 0.018)
            disp += bump3(Vector((ax, y, z)), (0.100, -0.135, 1.375), 0.052, 0.055, 0.058, 0.017)
            disp += bump3(Vector((ax, y, z)), (0.148, -0.095, 1.260), 0.058, 0.065, 0.090, 0.020)
            disp += bump3(Vector((ax, y, z)), (0.044, -0.108, 1.090), 0.028, 0.045, 0.085, 0.013)
        # 7. Muscular buttocks (gluteus maximus + cleft + medius hip shelf)
        if ca < -0.22 and 0.86 <= z <= 1.02:
            disp += bump3(Vector((ax, y, z)), (0.074, -0.148, 0.915), 0.058, 0.065, 0.055, 0.020)
            disp -= bump3(Vector((ax, y, z)), (0.000, -0.150, 0.905), 0.017, 0.065, 0.062, 0.015)

        p += out * disp
        return p

    def torso_weight(self, p):
        """Smooth hip/pelvis/spine/neck weights — closed hip even under extreme 100-deg flexion."""
        z = p.z
        w = {}
        if z < 0.995:
            # Smooth anatomical hip crease centered on thigh joint (±0.114, -0.036, 0.971)
            side_t = smooth(0.018, 0.145, abs(p.x))
            crease_z = 0.885 + 0.062 * side_t
            k_leg = (1.0 - smooth(crease_z - 0.058, crease_z + 0.058, z)) * smooth(0.006, 0.052, abs(p.x))
            k_leg *= 0.80
            if p.x >= 0:
                w['thigh_r'] = k_leg
            else:
                w['thigh_l'] = k_leg
            rem = 1.0 - k_leg
        else:
            rem = 1.0

        t1 = smooth(0.99, 1.11, z)
        t2 = smooth(1.10, 1.22, z)
        t3 = smooth(1.22, 1.35, z)
        tn = smooth(1.465, 1.545, z)
        th = smooth(1.555, 1.612, z)

        wp  = (1.0 - t1)
        ws1 = t1 * (1.0 - t2)
        ws2 = t2 * (1.0 - t3)
        ws3 = t3 * (1.0 - tn)
        wn  = tn * (1.0 - th)
        wh  = th

        if z > 1.38 and abs(p.x) > 0.11:
            kc = smooth(0.11, 0.20, abs(p.x)) * smooth(1.38, 1.46, z) * (1.0 - smooth(1.515, 1.555, z)) * 0.55
            cname = 'clavicle_r' if p.x >= 0 else 'clavicle_l'
            w[cname] = w.get(cname, 0.0) + kc * ws3
            ws3 *= (1.0 - kc)

        for bn, val in (('pelvis', wp), ('spine_01', ws1), ('spine_02', ws2), ('spine_03', ws3), ('neck_01', wn), ('Head', wh)):
            if val > 1e-4:
                w[bn] = w.get(bn, 0.0) + val * rem
        return self._norm_w(w)

    # ------------------------------------------------------------ Legs

    def leg_point(self, side, z, a):
        prof = [
            (0.090, 0.116, -0.082, 0.036, 0.034, 0.043, 0.045),  # ankle narrow
            (0.135, 0.116, -0.081, 0.037, 0.035, 0.043, 0.044),  # lower shin / Achilles
            (0.200, 0.116, -0.078, 0.045, 0.042, 0.046, 0.053),  # soleus taper
            (0.300, 0.118, -0.075, 0.060, 0.056, 0.050, 0.075),  # lower calf
            (0.385, 0.118, -0.072, 0.066, 0.061, 0.054, 0.082),  # gastrocnemius peak
            (0.455, 0.116, -0.060, 0.059, 0.056, 0.056, 0.065),  # below knee
            (0.500, 0.115, -0.048, 0.057, 0.056, 0.063, 0.058),  # knee lower loop
            (0.525, 0.114, -0.040, 0.059, 0.057, 0.069, 0.056),  # knee mid-low
            (0.548, 0.114, -0.036, 0.060, 0.059, 0.071, 0.056),  # patella center
            (0.575, 0.114, -0.035, 0.063, 0.063, 0.073, 0.060),  # knee upper
            (0.610, 0.115, -0.034, 0.072, 0.070, 0.080, 0.069),  # vastus medialis
            (0.695, 0.112, -0.032, 0.087, 0.080, 0.093, 0.085),  # mid thigh
            (0.785, 0.105, -0.030, 0.094, 0.082, 0.097, 0.095),  # upper thigh
            (0.855, 0.094, -0.028, 0.095, 0.080, 0.098, 0.104),  # groin junction
        ]
        if z <= prof[0][0]:
            cx, cy, rxo, rxi, ryf, ryb = prof[0][1:]
        elif z >= prof[-1][0]:
            cx, cy, rxo, rxi, ryf, ryb = prof[-1][1:]
        else:
            for k in range(len(prof) - 1):
                z0, z1 = prof[k][0], prof[k + 1][0]
                if z0 <= z <= z1:
                    t = (z - z0) / (z1 - z0)
                    t = t * t * (3 - 2 * t)
                    cx, cy, rxo, rxi, ryf, ryb = [prof[k][j] + (prof[k + 1][j] - prof[k][j]) * t for j in range(1, 7)]
                    break

        ca, sa = cos(a), sin(a)
        rx = rxo if sa >= 0 else rxi
        ry = ryf if ca >= 0 else ryb
        lx = rx * sa
        ly = ry * ca

        out = Vector((sa, ca, 0.0)).normalized()
        disp = 0.0
        # Bold quadriceps (rectus femoris + vastus lateralis + teardrop vastus medialis)
        if 0.56 < z < 0.84:
            if ca > 0.15:
                disp += bump3(Vector((lx, ly, z)), (0.005, 0.088, 0.705), 0.032, 0.045, 0.095, 0.016)
            if sa > 0.22:
                disp += bump3(Vector((lx, ly, z)), (0.078, 0.015, 0.695), 0.040, 0.055, 0.095, 0.014)
            if sa < -0.12 and ca > -0.05:
                disp += bump3(Vector((lx, ly, z)), (-0.054, 0.054, 0.615), 0.032, 0.042, 0.048, 0.015)
        # Crisp patella (kneecap) + patellar tendon + popliteal hollow behind knee
        if 0.49 < z < 0.60:
            if ca > 0.35:
                disp += bump3(Vector((lx, ly, z)), (0.000, 0.070, 0.548), 0.024, 0.030, 0.024, 0.013)
                disp += bump3(Vector((lx, ly, z)), (0.000, 0.062, 0.502), 0.014, 0.025, 0.022, 0.006)
            if ca < -0.35:
                disp -= bump3(Vector((lx, ly, z)), (0.000, -0.058, 0.540), 0.026, 0.030, 0.028, 0.010)
        # Crisp anterior tibial shin crest
        if 0.13 < z < 0.49 and ca > 0.45:
            disp += bump3(Vector((lx, ly, z)), (-0.006, 0.050, 0.315), 0.013, 0.025, 0.16, 0.0075)
        # Bold twin-headed gastrocnemius calves + Achilles tendon + flanking hollows
        if 0.11 < z < 0.48 and ca < -0.08:
            disp += bump3(Vector((lx, ly, z)), (-0.030, -0.070, 0.355), 0.028, 0.040, 0.055, 0.016)
            disp += bump3(Vector((lx, ly, z)), ( 0.032, -0.070, 0.392), 0.028, 0.040, 0.052, 0.015)
            disp -= bump3(Vector((lx, ly, z)), ( 0.000, -0.075, 0.372), 0.010, 0.035, 0.045, 0.006)
            disp += bump3(Vector((lx, ly, z)), ( 0.000, -0.044, 0.145), 0.012, 0.025, 0.068, 0.0085)
            disp -= bump3(Vector((abs(lx), ly, z)), (0.028, -0.038, 0.132), 0.012, 0.025, 0.046, 0.007)
        # Prominent ankle malleoli (inner bone higher than outer bone)
        if z < 0.135:
            disp += bump3(Vector((lx, ly, z)), (-0.034, -0.004, 0.098), 0.012, 0.018, 0.016, 0.0075)
            disp += bump3(Vector((lx, ly, z)), ( 0.036, -0.012, 0.086), 0.012, 0.018, 0.016, 0.0070)

        x = side * (cx + lx + out.x * disp)
        y = cy + ly + out.y * disp
        if side > 0:
            x = max(0.006, x)
        else:
            x = min(-0.006, x)
        return Vector((x, y, z))

    def leg_weight(self, side, p):
        s = 'r' if side > 0 else 'l'
        z = p.z
        # Smooth hip crease matching torso_weight.
        side_t = smooth(0.018, 0.145, abs(p.x))
        crease_z = 0.885 + 0.062 * side_t
        k_pelv = smooth(crease_z - 0.068, crease_z + 0.048, z) * (0.65 - 0.32 * side_t)
        k_calf = smooth(0.492, 0.592, z)
        k_foot = 1.0 - smooth(0.055, 0.115, z)
        w_thigh = (1.0 - k_pelv) * k_calf
        w_calf  = (1.0 - k_pelv) * (1.0 - k_calf) * (1.0 - k_foot)
        w_foot  = (1.0 - k_pelv) * (1.0 - k_calf) * k_foot
        return self._norm_w({'pelvis': k_pelv, f'thigh_{s}': w_thigh, f'calf_{s}': w_calf, f'foot_{s}': w_foot})

    # ------------------------------------------------------------ Refined Anatomical 5-Toed Foot

    def foot_weight(self, side, p):
        s = 'r' if side > 0 else 'l'
        k_calf = smooth(0.062, 0.112, p.z) * (1.0 - smooth(-0.03, 0.04, p.y))
        # Smooth metatarsal bend centered at ball_l / ball_r (y = 0.0547)
        k_ball = smooth(0.028, 0.076, p.y)
        w_rem = 1.0 - k_calf
        return self._norm_w({
            f'calf_{s}': k_calf,
            f'foot_{s}': w_rem * (1.0 - k_ball),
            f'ball_{s}': w_rem * k_ball,
        })

    def build_foot(self, side, ankle_ring):
        """Anatomical sculpted foot with smooth instep-to-toe slope, hollow medial arch,
        rounded calcaneus heel, ankle bones, and 5 snug sculpted Roman toes."""
        s = side
        N = len(ankle_ring)  # 24
        rings = [ankle_ring]

        v_steps = [0.15, 0.32, 0.50, 0.67, 0.81, 0.91, 0.97, 1.00]
        for v in v_steps:
            ring = []
            for i in range(N):
                a = 2.0 * pi * i / N
                ca, sa = cos(a), sin(a)  # ca: +1 front, -1 back; sa: +1 outer, -1 inner

                # Smooth sole outline from heel (y=-0.136) to metatarsal toe-root line (y=+0.082 inner -> +0.058 outer)
                u = ca
                slant = -0.015 * sa * max(0.0, ca)
                y_sole = -0.027 + 0.107 * u + slant
                w_ball = 0.049 * smooth(-0.30, 0.60, u) + 0.033 * (1.0 - smooth(-0.30, 0.60, u))
                arch_in = 0.012 * gauss(u + 0.08, 0.34) if sa < 0 else 0.0
                cx_sole = 0.117 + 0.009 * smooth(-0.4, 0.8, u)
                x_sole = cx_sole + (w_ball - arch_in) * sa

                x_ank = 0.116 + (0.036 if sa >= 0 else 0.034) * sa
                y_ank = -0.082 + (0.043 if ca >= 0 else 0.045) * ca

                if ca >= 0:
                    xy_t = smooth(0.0, 0.88, v)
                    # Smooth, natural low-sloping instep that flows seamlessly into the tops of the toes.
                    # At v=0.81 (metatarsal heads) z drops smoothly to ~0.024m (matching big toe top)
                    z_base = 0.090 * ((1.0 - v) ** 1.48) + 0.003
                    # Gentle anatomical instep arch only in upper-mid foot (v ~ 0.3..0.55), NOT a bulbous dome at v=0.8.
                    z_base += 0.011 * gauss(v - 0.38, 0.20) * (ca ** 0.8) * (1.0 - 0.35 * max(0.0, sa))
                    # Taper down cleanly toward the pinky side (outer edge lower than big toe side)
                    z_base *= (1.0 - 0.18 * max(0.0, sa) * smooth(0.4, 0.9, v))
                else:
                    xy_t = smooth(0.05, 0.84, v)
                    z_base = 0.090 * (1.0 - v) + 0.003
                    heel_bulge = 0.011 * gauss(v - 0.68, 0.20) * ((-ca) ** 1.2)
                    y_sole -= heel_bulge

                x = x_ank + (x_sole - x_ank) * xy_t
                y = y_ank + (y_sole - y_ank) * xy_t

                if v > 0.90:
                    tuck = (v - 0.90) / 0.10
                    x = x + (cx_sole - x) * 0.07 * tuck
                    y = y + (-0.028 - y) * 0.025 * tuck
                    z_base = max(0.002, z_base - 0.004 * tuck)

                # Authentic hollow medial plantar arch
                if sa < -0.18 and v > 0.62:
                    arch_lift = 0.014 * gauss(y + 0.026, 0.036) * ((-sa) ** 1.25) * smooth(0.62, 1.0, v)
                    z_base += arch_lift

                # Subtle extensor tendons on top of instep
                if ca > 0.35 and 0.25 < v < 0.78:
                    z_base += 0.0018 * math.cos(sa * 10.0) * sin(pi * (v - 0.25) / 0.53)

                p = Vector((s * x, y, max(0.0015, z_base)))
                ring.append(self.v(p, self.foot_weight(s, p)))
            rings.append(ring)

        if s > 0:
            self.loft_rings(rings, 'skin', closed=True)
        else:
            self.loft_rings([list(reversed(r)) for r in rings], 'skin', closed=True)

        # Close plantar sole cleanly
        last = rings[-1]
        inner_sole = []
        for i in range(N):
            p0 = self.verts[last[i]]
            cx_m = s * (0.118 + 0.008 * smooth(-0.08, 0.06, p0.y))
            p_in = Vector((p0.x * 0.45 + cx_m * 0.55, p0.y * 0.85 + (-0.028) * 0.15, p0.z))
            p_in.z = max(0.0015, 0.002 + 0.008 * gauss(p_in.y + 0.026, 0.035))
            inner_sole.append(self.v(p_in, self.foot_weight(s, p_in)))

        if s > 0:
            self.loft_rings([last, inner_sole], 'skin', closed=True)
            for k in range(1, N // 2 - 1):
                self.f((inner_sole[k], inner_sole[k + 1], inner_sole[N - k - 1], inner_sole[N - k]), 'skin')
            self.f((inner_sole[0], inner_sole[1], inner_sole[N - 1]), 'skin')
            self.f((inner_sole[N // 2 - 1], inner_sole[N // 2], inner_sole[N // 2 + 1]), 'skin')
        else:
            self.loft_rings([list(reversed(last)), list(reversed(inner_sole))], 'skin', closed=True)
            for k in range(1, N // 2 - 1):
                self.f((inner_sole[k], inner_sole[N - k], inner_sole[N - k - 1], inner_sole[k + 1]), 'skin')
            self.f((inner_sole[0], inner_sole[N - 1], inner_sole[1]), 'skin')
            self.f((inner_sole[N // 2 - 1], inner_sole[N // 2 + 1], inner_sole[N // 2]), 'skin')

        # --- 5 Snug, Natural, Sculpted Roman Toes ---
        # Rooted smoothly inside the sloped metatarsal margin so there is ZERO step or gap.
        toe_specs = [
            # (x_abs, y_base, length, rx, rz, yaw_deg)
            (0.091, 0.075, 0.044, 0.0132, 0.0108,  1.0),  # Hallux (big toe)
            (0.113, 0.074, 0.042, 0.0088, 0.0084,  0.0),  # 2nd toe
            (0.130, 0.069, 0.037, 0.0082, 0.0079, -1.2),  # 3rd toe
            (0.145, 0.062, 0.032, 0.0076, 0.0073, -2.5),  # 4th toe
            (0.159, 0.053, 0.025, 0.0072, 0.0067, -4.5),  # 5th toe
        ]
        for ti, (tx, ty, tlen, trx, trz, yaw_deg) in enumerate(toe_specs):
            self._build_toe(s, tx, ty, tlen, trx, trz, yaw_deg, is_big=(ti == 0))

    def _build_toe(self, side, tx, ty, length, rx, rz, yaw_deg, is_big=False):
        n_seg = 10 if is_big else 8
        yaw = math.radians(yaw_deg)
        fwd = Vector((sin(yaw), cos(yaw), 0.0))
        right = Vector((cos(yaw), -sin(yaw), 0.0))
        up = Vector((0.0, 0.0, 1.0))

        # Root extends back to -0.45*length to blend seamlessly inside the low forefoot slope.
        stations = [
            (-0.45, 1.04, 1.08,  0.0025),
            (-0.10, 1.02, 1.04,  0.0012),
            ( 0.22, 0.92, 0.92,  0.0000),
            ( 0.50, 0.96, 0.95,  0.0005),
            ( 0.74, 0.92, 0.86, -0.0012),
            ( 0.90, 0.84, 0.74, -0.0020),
            ( 1.00, 0.42, 0.36, -0.0022),
        ]
        z0 = rz + 0.0025
        base = Vector((tx, ty, z0))
        rings = []
        for u, sx, sz, dz in stations:
            c = base + fwd * (u * length) + up * dz
            ring = []
            for k in range(n_seg):
                ang = 2.0 * pi * k / n_seg
                ca, sa = cos(ang), sin(ang)
                lx = rx * sx * sa
                lz = rz * sz * ca
                if ca < 0:
                    lz *= 0.80
                if u >= 0.68 and ca > 0.35:
                    lz *= 0.84  # toenail plane
                lp = c + right * lx + up * lz
                wp = Vector((side * lp.x, lp.y, max(0.0015, lp.z)))
                ring.append(self.v(wp, self.foot_weight(side, wp)))
            rings.append(ring)

        root_c = base + fwd * (-0.50 * length) + up * 0.002
        rp = Vector((side * root_c.x, root_c.y, root_c.z))
        rc = self.v(rp, self.foot_weight(side, rp))
        tip_c = base + fwd * (1.03 * length) + up * (-0.0022)
        tp = Vector((side * tip_c.x, tip_c.y, max(0.002, tip_c.z)))
        tc = self.v(tp, self.foot_weight(side, tp))

        if side > 0:
            self.loft_rings(rings, 'skin', closed=True)
            for k in range(n_seg):
                m = (k + 1) % n_seg
                self.f((rc, rings[0][m], rings[0][k]), 'skin')
                self.f((tc, rings[-1][k], rings[-1][m]), 'skin')
        else:
            rev = [list(reversed(r)) for r in rings]
            self.loft_rings(rev, 'skin', closed=True)
            for k in range(n_seg):
                m = (k + 1) % n_seg
                self.f((rc, rev[0][m], rev[0][k]), 'skin')
                self.f((tc, rev[-1][k], rev[-1][m]), 'skin')

    # ------------------------------------------------------------ Arms

    def arm_point(self, side, x_abs, a):
        # Smooth rounded deltoid transition from torso armhole (x ~ 0.195..0.212) to wrist (0.706)
        prof = [
            (0.210, -0.056, 1.448, 0.072, 0.074, 0.072, 0.068),  # smooth shoulder collar transition
            (0.250, -0.064, 1.452, 0.068, 0.070, 0.070, 0.062),  # full rounded deltoid cap
            (0.305, -0.068, 1.452, 0.058, 0.060, 0.058, 0.054),  # deltoid insertion
            (0.365, -0.070, 1.452, 0.058, 0.061, 0.056, 0.054),  # bicep / tricep peak
            (0.422, -0.072, 1.454, 0.050, 0.052, 0.048, 0.046),  # elbow proximal
            (0.446, -0.073, 1.455, 0.047, 0.050, 0.045, 0.044),  # elbow crease 1
            (0.465, -0.073, 1.455, 0.047, 0.053, 0.045, 0.045),  # elbow center / olecranon
            (0.486, -0.072, 1.455, 0.052, 0.053, 0.049, 0.047),  # elbow distal
            (0.525, -0.071, 1.455, 0.056, 0.054, 0.052, 0.048),  # brachioradialis peak
            (0.575, -0.070, 1.455, 0.048, 0.046, 0.043, 0.041),  # mid forearm
            (0.635, -0.068, 1.454, 0.039, 0.038, 0.034, 0.032),  # lower forearm
            (0.680, -0.066, 1.453, 0.034, 0.033, 0.027, 0.026),  # wrist proximal
            (0.706, -0.064, 1.452, 0.034, 0.033, 0.024, 0.023),  # wrist joint
        ]
        if x_abs <= prof[0][0]:
            cy, cz, ryf, ryb, rzt, rzb = prof[0][1:]
        elif x_abs >= prof[-1][0]:
            cy, cz, ryf, ryb, rzt, rzb = prof[-1][1:]
        else:
            for k in range(len(prof) - 1):
                x0, x1 = prof[k][0], prof[k + 1][0]
                if x0 <= x_abs <= x1:
                    t = (x_abs - x0) / (x1 - x0)
                    t = t * t * (3 - 2 * t)
                    cy, cz, ryf, ryb, rzt, rzb = [prof[k][j] + (prof[k + 1][j] - prof[k][j]) * t for j in range(1, 7)]
                    break

        ca, sa = cos(a), sin(a)
        ry = ryf if ca >= 0 else ryb
        rz = rzt if sa >= 0 else rzb
        ly = ry * ca
        lz = rz * sa

        out = Vector((0.0, ca, sa)).normalized()
        disp = 0.0
        # Full sculpted 3-head deltoid cap (no boxy step)
        if x_abs < 0.34:
            disp += bump3(Vector((x_abs, ly, lz)), (0.255, 0.002, 0.064), 0.052, 0.058, 0.042, 0.014)
            disp += bump3(Vector((x_abs, ly, lz)), (0.250, 0.046, 0.028), 0.045, 0.040, 0.040, 0.010)
            disp += bump3(Vector((x_abs, ly, lz)), (0.250, -0.046, 0.028), 0.045, 0.040, 0.040, 0.010)
        # Bold biceps & horseshoe triceps
        if 0.29 < x_abs < 0.45:
            disp += bump3(Vector((x_abs, ly, lz)), (0.372, 0.052, 0.016), 0.044, 0.036, 0.038, 0.015)
            disp += bump3(Vector((x_abs, ly, lz)), (0.352, -0.052, -0.014), 0.048, 0.036, 0.040, 0.016)
            disp -= bump3(Vector((x_abs, ly, lz)), (0.375, 0.005, -0.044), 0.042, 0.028, 0.026, 0.006)
        # Elbow olecranon + cubital hollow
        if 0.43 < x_abs < 0.50:
            disp += bump3(Vector((x_abs, ly, lz)), (0.465, -0.052, -0.006), 0.018, 0.026, 0.024, 0.009)
            disp -= bump3(Vector((x_abs, ly, lz)), (0.460, 0.047, 0.002), 0.016, 0.024, 0.024, 0.006)
        # Muscular forearm brachioradialis & flexors
        if 0.48 < x_abs < 0.65:
            disp += bump3(Vector((x_abs, ly, lz)), (0.535, 0.046, 0.030), 0.050, 0.032, 0.030, 0.013)
            disp += bump3(Vector((x_abs, ly, lz)), (0.540, -0.038, -0.028), 0.054, 0.032, 0.030, 0.011)
        if x_abs > 0.66:
            disp += bump3(Vector((x_abs, ly, lz)), (0.692, -0.028, 0.016), 0.012, 0.014, 0.014, 0.004)

        return Vector((side * x_abs, cy + ly + out.y * disp, cz + lz + out.z * disp))

    def arm_weight(self, side, p):
        s = 'r' if side > 0 else 'l'
        ax = abs(p.x)
        k_clav = 1.0 - smooth(0.180, 0.262, ax)
        k_chest = (1.0 - smooth(0.185, 0.240, ax)) * (1.0 - smooth(1.39, 1.455, p.z)) * 0.42
        k_low = smooth(0.422, 0.504, ax)
        k_hand = smooth(0.682, 0.722, ax)

        w_arm = 1.0 - k_chest
        return self._norm_w({
            'spine_03': k_chest,
            f'clavicle_{s}': w_arm * k_clav * (1.0 - k_low),
            f'upperarm_{s}': w_arm * (1.0 - k_clav) * (1.0 - k_low),
            f'lowerarm_{s}': w_arm * k_low * (1.0 - k_hand),
            f'hand_{s}': w_arm * k_low * k_hand,
        })

    # ------------------------------------------------------------ Crisp Anatomical Hand (SLERP Fist Curl)

    def build_hand(self, side, wrist_ring):
        s = side
        sname = 'r' if s > 0 else 'l'
        N = len(wrist_ring)  # 16
        palm_stations = [
            (0.728, -0.062, 1.451, 0.041, 0.037, 0.021, 0.022),
            (0.756, -0.060, 1.450, 0.048, 0.041, 0.020, 0.022),
            (0.785, -0.062, 1.450, 0.048, 0.044, 0.018, 0.019),
            (0.812, -0.062, 1.450, 0.046, 0.044, 0.016, 0.016),
            (0.822, -0.062, 1.450, 0.042, 0.040, 0.011, 0.011),
        ]
        rings = [wrist_ring]
        for st_idx, (xa, cy, cz, ryf, ryb, rzt, rzb) in enumerate(palm_stations):
            ring = []
            for i in range(N):
                a = 2.0 * pi * i / N
                ca, sa = cos(a), sin(a)
                ry = ryf if ca >= 0 else ryb
                rz = rzt if sa >= 0 else rzb
                y = cy + ry * ca
                z = cz + rz * sa
                x_adj = xa
                if st_idx >= 3:
                    x_adj += 0.006 * ca - 0.008 * max(0.0, -ca)
                # Sculpted thenar & hypothenar palm pads + fuller thumb-web gusset
                if 0.72 < xa < 0.80 and sa < 0.25:
                    if ca > 0.25:
                        # Rich fleshy thenar mound bridging palm cleanly into thumb_01.
                        z -= 0.014 * gauss(xa - 0.752, 0.026) * (ca ** 0.75) * max(0.0, -sa + 0.15)
                        y += 0.007 * gauss(xa - 0.758, 0.024) * (ca ** 1.4)
                    elif ca < -0.15 and sa < -0.1:
                        z -= 0.007 * gauss(xa - 0.762, 0.028) * ((-ca) ** 0.8) * (-sa)
                    elif sa < -0.1:
                        z += 0.0045 * gauss(xa - 0.772, 0.022) * (-sa)
                # Prominent dorsal knuckles & metacarpal tendons
                if st_idx in (2, 3) and sa > 0.30:
                    kn = sum(gauss(y - ky, 0.0085) for ky in (-0.025, -0.050, -0.078, -0.100))
                    z += (0.0055 if st_idx == 3 else 0.0025) * kn * sa
                w = {f'hand_{sname}': 1.0}
                if st_idx == 0:
                    w = self._norm_w({f'lowerarm_{sname}': 0.18, f'hand_{sname}': 0.82})
                p = Vector((s * x_adj, y, z))
                ring.append(self.v(p, w))
            rings.append(ring)

        if s > 0:
            self.loft_rings(rings, 'skin', closed=True)
        else:
            self.loft_rings([list(reversed(r)) for r in rings], 'skin', closed=True)

        last = rings[-1]
        top_ids = [last[i] for i in range(0, 9)]
        bot_ids = [last[(16 - i) % 16] for i in range(0, 9)]
        for k in range(8):
            if k == 0:
                tri = (top_ids[0], top_ids[1], bot_ids[1])
                self.f(tri if s > 0 else tri[::-1], 'skin')
            elif k == 7:
                tri = (top_ids[7], top_ids[8], bot_ids[7])
                self.f(tri if s > 0 else tri[::-1], 'skin')
            else:
                q = (top_ids[k], top_ids[k + 1], bot_ids[k + 1], bot_ids[k])
                self.f(q if s > 0 else q[::-1], 'skin')

        for fname, fist_pts, r_base, r_tip, tip_ext in FINGER_SPECS:
            self._build_curled_finger(s, fname, fist_pts, r_base, r_tip, tip_ext)

    def _build_curled_finger(self, side, fname, fist_pts, r_base, r_tip, tip_ext):
        """Construct finger in straight open space, assign crisp rigid-phalanx + single-hinge weights,
        and curl via pure Quaternion SLERP (NO LBS collapse, NO post-hoc fist displacement.) so
        BOTH fist around sword AND open hand (open=1.0) are 100% clean and undistorted."""
        s = side
        sname = 'r' if s > 0 else 'l'
        (s0, s1, s2), (p0, p1, p2), q_s2f = _finger_straight_and_curl(fname, fist_pts)
        q_id = Quaternion()

        d01 = (s1 - s0)
        d12 = (s2 - s1)
        l01 = d01.length
        dir0 = d01.normalized()
        dir1 = d12.normalized()
        s3 = s2 + dir1 * tip_ext

        ref_up = Vector((-0.25, 0.55, 0.80)).normalized() if fname == 'thumb' else Vector((0.0, 0.0, 1.0))

        # Stations: clean phalanx shafts (100% single-bone weight) + tight knuckle hinge ring right at 0.0, 1.0, 2.0.
        # (t, r_scale, dz, hinge_pair)
        # hinge_pair: (bone_a, bone_b, alpha_b)
        stations = [
            (-0.34, 1.15 if fname == 'thumb' else 1.04, 0.000, ('hand', 'hand', 0.0)),  # buried root in palm
            ( 0.00, 1.08, 0.0012, ('hand', '01', 0.50)),                               # MCP knuckle hinge
            ( 0.22, 0.96, 0.0002, ('01',   '01', 0.00)),                               # proximal base
            ( 0.52, 0.92, 0.0000, ('01',   '01', 0.00)),                               # proximal mid
            ( 0.82, 0.95, 0.0008, ('01',   '01', 0.00)),                               # PIP proximal side
            ( 1.00, 1.06, 0.0018, ('01',   '02', 0.50)),                               # PIP knuckle hinge (SLERP)
            ( 1.18, 0.91, 0.0002, ('02',   '02', 0.00)),                               # middle base
            ( 1.54, 0.85, 0.0000, ('02',   '02', 0.00)),                               # middle mid
            ( 1.84, 0.86, 0.0006, ('02',   '02', 0.00)),                               # DIP proximal side
            ( 2.00, 0.92, 0.0012, ('02',   '03', 0.50)),                               # DIP knuckle hinge (SLERP)
            ( 2.24, 0.82, 0.0000, ('03',   '03', 0.00)),                               # distal base
            ( 2.60, 0.78, -0.0005, ('03',  '03', 0.00)),                               # distal pad
            ( 2.88, 0.68, -0.0010, ('03',  '03', 0.00)),                               # nail tip
            ( 3.00, 0.36, -0.0010, ('03',  '03', 0.00)),                               # tip cap ring
        ]

        q_map = {'hand': q_id, '01': q_s2f[0], '02': q_s2f[1], '03': q_s2f[2]}
        p_map = {'hand': s0,   '01': p0,       '02': p1,       '03': p2}
        s_map = {'hand': s0,   '01': s0,       '02': s1,       '03': s2}

        def eval_frame(t):
            if t <= 0.0:
                c, fwd = s0 + dir0 * (t * l01), dir0
            elif t <= 1.0:
                c, fwd = s0.lerp(s1, t), dir0
            elif t <= 2.0:
                c, fwd = s1.lerp(s2, t - 1.0), dir1
            else:
                c, fwd = s2.lerp(s3, t - 2.0), dir1
            side_v = fwd.cross(ref_up).normalized()
            up_v = side_v.cross(fwd).normalized()
            return c, fwd, side_v, up_v

        n_ring = 8
        rings = []
        for t, r_sc, dz, (ba, bb, alpha) in stations:
            c, fwd, side_v, up_v = eval_frame(t)
            r = (r_base + (r_tip - r_base) * clamp(t / 3.0)) * r_sc
            # Bone weights: pure single-bone on shafts, 50/50 ONLY right at the joint pivot.
            real_w = {}
            if ba == bb or alpha <= 1e-4:
                bn = f'hand_{sname}' if ba == 'hand' else f'{fname}_{ba}_{sname}'
                real_w[bn] = 1.0
            else:
                bna = f'hand_{sname}' if ba == 'hand' else f'{fname}_{ba}_{sname}'
                bnb = f'hand_{sname}' if bb == 'hand' else f'{fname}_{bb}_{sname}'
                real_w[bna] = 1.0 - alpha
                real_w[bnb] = alpha

            # SLERP quaternion & pivot for clean volume-preserving straight -> fist transform.
            q_curl = q_map[ba].slerp(q_map[bb], alpha)
            piv_s = s_map[bb] if alpha > 0 else s_map[ba]
            piv_f = p_map[bb] if alpha > 0 else p_map[ba]

            ring = []
            for k in range(n_ring):
                ang = 2.0 * pi * k / n_ring
                ca, sa = cos(ang), sin(ang)
                ry_r = r
                rz_r = r * (0.94 if ca > 0 else 0.90)
                if t >= 2.50 and ca > 0.35:
                    rz_r *= 0.80  # crisp fingernail facet
                pt_s = c + side_v * (ry_r * sa) + up_v * (rz_r * ca + dz)
                # Pure rigid/SLERP rotation around exact joint pivot -> ZERO distortion on open OR fist.
                pt_f = piv_f + q_curl @ (pt_s - piv_s)
                wp = Vector((s * pt_f.x, pt_f.y, pt_f.z))
                ring.append(self.v(wp, real_w))
            rings.append(ring)

        c_root = s0 + dir0 * (-0.38 * l01)
        rc = self.v(Vector((s * c_root.x, c_root.y, c_root.z)), {f'hand_{sname}': 1.0})
        c_tip = p2 + q_s2f[2] @ ((s3 + dir1 * 0.002) - s2)
        tc = self.v(Vector((s * c_tip.x, c_tip.y, c_tip.z)), {f'{fname}_03_{sname}': 1.0})

        if s > 0:
            self.loft_rings(rings, 'skin', closed=True)
            for k in range(n_ring):
                m = (k + 1) % n_ring
                self.f((rc, rings[0][m], rings[0][k]), 'skin')
                self.f((tc, rings[-1][k], rings[-1][m]), 'skin')
        else:
            rev = [list(reversed(r)) for r in rings]
            self.loft_rings(rev, 'skin', closed=True)
            for k in range(n_ring):
                m = (k + 1) % n_ring
                self.f((rc, rev[0][m], rev[0][k]), 'skin')
                self.f((tc, rev[-1][k], rev[-1][m]), 'skin')

    # ------------------------------------------------------------ Chiseled Roman Gladiator Head & Face

    def build_head(self, neck_top_ring):
        """High-craft 40-column chiseled Roman gladiator face & cranium strictly within helmet clearance.
        Uses front-concentrated angular spacing (2x denser columns across eyes, nose & mouth.) and a
        sloped masculine jawline + recessed eye globes for unmistakable Roman statue clarity."""
        N = len(neck_top_ring)  # 40
        # Non-uniform angular warp: packs columns ~1.9x denser across the front face (|a| < 55 deg)
        # while staying 1-to-1 aligned at i=0 (front) and i=20 (back) with zero extra triangles.
        def face_angle(i, warp=1.0):
            u = 2.0 * pi * i / N
            # Shift angles toward 0 (+Y front): u_warped = u - k * sin(u) (monotone for k < 1)
            return u - (0.44 * warp) * sin(u)

        # (z, rx, ry_front, ry_back, yc, jaw_lift, warp)
        head_rows = [
            (1.598, 0.050, 0.056, 0.061, -0.014, 0.000, 0.35),  # throat / under-chin
            (1.608, 0.048, 0.071, 0.065, -0.007, 0.008, 0.70),  # chin underside
            (1.620, 0.058, 0.076, 0.070, -0.002, 0.010, 0.90),  # strong square chin & jawline
            (1.633, 0.065, 0.076, 0.076,  0.000, 0.008, 1.00),  # lower jaw / mentolabial
            (1.644, 0.068, 0.076, 0.080,  0.000, 0.005, 1.00),  # lower lip
            (1.651, 0.070, 0.075, 0.082,  0.000, 0.003, 1.00),  # mouth parting crease
            (1.658, 0.071, 0.076, 0.085,  0.000, 0.001, 1.00),  # upper lip
            (1.667, 0.072, 0.076, 0.087,  0.000, 0.000, 1.00),  # subnasale / philtrum
            (1.676, 0.074, 0.076, 0.089,  0.000, 0.000, 1.00),  # nose tip & nostril wings
            (1.688, 0.075, 0.076, 0.091,  0.000, 0.000, 1.00),  # cheekbones / mid nose bridge
            (1.699, 0.075, 0.075, 0.092, -0.001, 0.000, 1.00),  # lower eyelid rim
            (1.707, 0.075, 0.074, 0.093, -0.001, 0.000, 1.00),  # eye center / nasion
            (1.714, 0.075, 0.075, 0.094, -0.001, 0.000, 1.00),  # upper eyelid hood
            (1.724, 0.076, 0.079, 0.094, -0.001, 0.000, 1.00),  # strong supraorbital brow ridge
            (1.740, 0.076, 0.079, 0.094, -0.002, 0.000, 0.85),  # forehead
            (1.758, 0.075, 0.076, 0.092, -0.004, 0.000, 0.65),  # hairline
            (1.776, 0.070, 0.072, 0.086, -0.005, 0.000, 0.40),  # upper cranium
            (1.794, 0.056, 0.058, 0.069, -0.006, 0.000, 0.20),  # crown rim
            (1.807, 0.029, 0.031, 0.035, -0.006, 0.000, 0.00),  # crown top
        ]

        rings = [neck_top_ring]
        for z, rx, ryf, ryb, yc, jlift, warp in head_rows:
            ring = []
            for i in range(N):
                a = face_angle(i, warp)
                ca, sa = cos(a), sin(a)
                ry = ryf if ca >= 0 else ryb
                jaw_taper = 1.0 - 0.18 * max(0.0, ca) * smooth(1.66, 1.608, z)
                jaw_ang = 0.06 * (sin(2 * a) ** 2) * smooth(1.612, 1.638, z) * (1.0 - smooth(1.665, 1.705, z))
                x = rx * (jaw_taper + jaw_ang) * sa
                y = yc + ry * ca
                ax = abs(x)
                zz = z + jlift * (abs(sa) ** 1.6)

                # --- Sculpt Heroic Roman Statue Facial Planes ---
                # 1. Strong square Roman chin + subtle cleft
                if ca > 0.55 and 1.602 < z < 1.636:
                    chin = gauss(ax, 0.015) * gauss(z - 1.619, 0.009)
                    y += 0.0115 * chin
                    y -= 0.0018 * gauss(ax, 0.0032) * gauss(z - 1.619, 0.006)
                    zz -= 0.0020 * chin
                # 2. Compact, resolute sculpted lips (natural mouth width +/- 17mm)
                if ca > 0.65 and 1.628 < z < 1.668:
                    mw = gauss(ax, 0.0145)
                    bow = 1.0 + 0.14 * gauss(ax - 0.0055, 0.0035)
                    y += 0.0068 * mw * bow * gauss(z - 1.6565, 0.0034)
                    y += 0.0065 * mw * gauss(z - 1.6440, 0.0036)
                    y -= 0.0042 * gauss(ax, 0.0165) * gauss(z - 1.6505, 0.0020)
                    y -= 0.0045 * gauss(ax, 0.0145) * gauss(z - 1.6335, 0.0048)
                    y -= 0.0018 * gauss(ax, 0.0035) * gauss(z - 1.664, 0.0040)
                # 3. Crisp straight aquiline Roman nose
                if ca > 0.68 and 1.666 < z < 1.724:
                    n_vert = smooth(1.667, 1.675, z) * (1.0 - smooth(1.714, 1.724, z))
                    aquiline = 1.0 + 0.10 * gauss(z - 1.695, 0.008)
                    tip_boost = 1.18 - 0.40 * smooth(1.676, 1.714, z)
                    bridge = 0.0175 * gauss(ax, 0.0064) * n_vert * tip_boost * aquiline
                    alae = 0.0070 * gauss(ax - 0.0110, 0.0038) * gauss(z - 1.676, 0.0042)
                    nostril = -0.0040 * gauss(ax - 0.0070, 0.0028) * gauss(z - 1.670, 0.0028)
                    y += bridge + alae + nostril
                    zz -= 0.0025 * gauss(ax, 0.0075) * gauss(z - 1.676, 0.0045)
                # 4. Chiseled cheekbones & subtle masculine cheek planes (no harsh crease)
                if ca > 0.12 and 1.645 < z < 1.712:
                    ck = gauss(ax - 0.047, 0.015) * gauss(z - 1.689, 0.012)
                    x += (1 if x >= 0 else -1) * 0.0048 * ck
                    y += 0.0048 * ck
                    hl = gauss(ax - 0.044, 0.014) * gauss(z - 1.656, 0.014)
                    x -= (1 if x >= 0 else -1) * 0.0022 * hl
                    y -= 0.0018 * hl
                # 5. Deep heroic eye sockets + almond upper/lower eyelids + stoic Roman brow.
                if ca > 0.50 and 1.692 < z < 1.738:
                    ex_g = gauss(ax - 0.0265, 0.0112)
                    # Orbital recess
                    y -= 0.0115 * ex_g * gauss(z - 1.707, 0.0075)
                    # Almond eyeball fullness inside eyelids
                    y += 0.0065 * gauss(ax - 0.0265, 0.0080) * gauss(z - 1.707, 0.0040)
                    # Crisp upper & lower eyelid rims
                    y += 0.0062 * gauss(ax - 0.0265, 0.0105) * gauss(z - 1.713, 0.0026)
                    y += 0.0042 * gauss(ax - 0.0265, 0.0095) * gauss(z - 1.700, 0.0026)
                    # Strong stoic Roman brow ridge
                    brow = gauss(ax - 0.025, 0.022) * gauss(z - 1.724, 0.0065)
                    y += 0.0095 * brow
                    y -= 0.0026 * gauss(ax, 0.0060) * gauss(z - 1.721, 0.0055)

                # Strict helmet clearance ellipsoid centered at (0, 0.006, 1.700)
                ex = x / 0.083
                ey = (y - 0.006) / 0.097
                ez = (zz - 1.700) / 0.115
                e2 = ex * ex + ey * ey + ez * ez
                if e2 > 1.0:
                    sc = 1.0 / math.sqrt(e2)
                    x *= sc
                    y = 0.006 + (y - 0.006) * sc
                    zz = 1.700 + (zz - 1.700) * sc

                p = Vector((x, y, zz))
                col = (1.0, 1.0, 1.0)
                if ca > 0.45:
                    # Subtle stylized Roman eyebrows, almond eye-lash/iris shadow, lip line & warrior stubble
                    brow_m = gauss(ax - 0.0265, 0.0135) * gauss(z - 1.722, 0.0030)
                    lash_m = gauss(ax - 0.0265, 0.0085) * gauss(z - 1.7085, 0.0028)
                    iris_m = gauss(ax - 0.0265, 0.0042) * gauss(z - 1.7068, 0.0032)
                    lip_m = gauss(ax, 0.0150) * gauss(z - 1.6505, 0.0022)
                    nost_m = gauss(ax - 0.0070, 0.0035) * gauss(z - 1.670, 0.0028)
                    stub_m = smooth(1.658, 1.634, z) * smooth(0.062, 0.014, ax) * smooth(1.606, 1.616, z) * 0.16
                    dark = clamp(0.48 * brow_m + 0.44 * lash_m + 0.36 * iris_m + 0.30 * lip_m + 0.40 * nost_m + stub_m, 0.0, 0.68)
                    col = tuple(clamp(1.0 - dark * k, 0.25, 1.0) for k in (0.94, 1.04, 1.12))

                w_head = smooth(1.592, 1.622, zz)
                w = {'Head': w_head, 'neck_01': 1.0 - w_head} if w_head < 0.999 else {'Head': 1.0}
                ring.append(self.v(p, w, col=col))
            rings.append(ring)

        for r_idx in range(len(rings) - 1):
            r0, r1 = rings[r_idx], rings[r_idx + 1]
            for i in range(N):
                j = (i + 1) % N
                c = (self.verts[r0[i]] + self.verts[r0[j]] + self.verts[r1[j]] + self.verts[r1[i]]) * 0.25
                hair_z = 1.745 + 0.012 * smooth(0.03, 0.08, c.y) - 0.072 * smooth(0.01, -0.06, c.y)
                is_hair = (c.z > hair_z) and not (c.y > 0.045 and c.z < 1.748)
                if is_hair:
                    for vid in (r0[i], r0[j], r1[j], r1[i]):
                        if self.verts[vid].z > hair_z - 0.006:
                            self.vcol_hint[vid] = (0.13, 0.09, 0.065)
                self.f((r0[i], r0[j], r1[j], r1[i]), 'cloth' if is_hair else 'skin')

        top_v = self.v(Vector((0.0, -0.006, 1.813)), {'Head': 1.0}, col=(0.13, 0.09, 0.065))
        for i in range(N):
            self.f((rings[-1][i], rings[-1][(i + 1) % N], top_v), 'cloth')

        for s in (1, -1):
            self._build_ear(s)

    def _build_ear(self, side):
        n = 10
        layers = [
            (0.071, 0.014, 0.024, 0.000),
            (0.078, 0.015, 0.026, -0.003),
            (0.0825, 0.013, 0.024, -0.006),
            (0.0802, 0.007, 0.014, -0.004),
        ]
        rings = []
        for x_abs, ry, rz, dy in layers:
            ring = []
            for k in range(n):
                ang = 2.0 * pi * k / n
                ca, sa = cos(ang), sin(ang)
                ry_k = ry * (0.78 if sa < 0 else 1.05)
                p = Vector((side * x_abs, -0.010 + dy + ry_k * ca, 1.690 + rz * sa))
                col = (0.74, 0.70, 0.68) if x_abs == 0.0802 else (1.0, 1.0, 1.0)
                ring.append(self.v(p, {'Head': 1.0}, col=col))
            rings.append(ring)
        bp = Vector((side * 0.068, -0.010, 1.690))
        bv = self.v(bp, {'Head': 1.0})
        cp = Vector((side * 0.079, -0.014, 1.690))
        cv = self.v(cp, {'Head': 1.0}, col=(0.70, 0.66, 0.64))
        if side > 0:
            self.loft_rings(rings, 'skin', closed=True)
            for k in range(n):
                m = (k + 1) % n
                self.f((bv, rings[0][m], rings[0][k]), 'skin')
                self.f((rings[-1][k], rings[-1][m], cv), 'skin')
        else:
            rev = [list(reversed(r)) for r in rings]
            self.loft_rings(rev, 'skin', closed=True)
            for k in range(n):
                m = (k + 1) % n
                self.f((bv, rev[0][m], rev[0][k]), 'skin')
                self.f((rev[-1][k], rev[-1][m], cv), 'skin')

    # ------------------------------------------------------------ Assemble Whole Watertight Body

    def build_all(self):
        N_T = 40  # 40 cols around torso/head -> crisp muscles & chiseled face.
        torso_zs = [
            0.865, 0.895, 0.928, 0.962, 0.996, 1.032,  # 0..5: hip / buttocks / iliac
            1.072, 1.118, 1.168, 1.218, 1.268, 1.320,  # 6..11: waist / abs / lower chest
            1.375, 1.442, 1.498,                        # 12..14: armhole band.
            1.522, 1.544, 1.568, 1.592,                 # 15..18: smooth trapezius -> neck
        ]
        t_rings = []
        for z in torso_zs:
            ring = []
            for i in range(N_T):
                a = 2.0 * pi * i / N_T
                p = self.torso_point(z, a)
                ring.append(self.v(p, self.torso_weight(p)))
            t_rings.append(ring)

        # Armhole: 6 cols wide x 2 rows tall = 16-vert boundary loop.
        # Right center = col 10 (+X) -> cols 7..12 (6 quads, boundary verts 7..13)
        # Left center  = col 30 (-X) -> cols 27..32 (6 quads, boundary verts 27..33)
        r_arm_cols = set(range(7, 13))
        l_arm_cols = set(range(27, 33))

        for r in range(len(t_rings) - 1):
            r0, r1 = t_rings[r], t_rings[r + 1]
            z_mid = 0.5 * (torso_zs[r] + torso_zs[r + 1])
            for i in range(N_T):
                if r in (12, 13) and (i in r_arm_cols or i in l_arm_cols):
                    continue
                j = (i + 1) % N_T
                # Inner loincloth/subligaculum strictly `cloth` or `skin` on shared verts with identical weights.
                mat = 'cloth' if (z_mid < 1.000) else 'skin'
                self.f((r0[i], r0[j], r1[j], r1[i]), mat)

        # Darken inner subligaculum `cloth` briefs cleanly (avoid pale underwear under skirt)
        # Note: face-corner color gets applied in to_blender_object per-face material so skin stays warm.

        # --- Closed Perineal Bridge (4 segments -> 20 + 4 = 24-vert legs) ---
        p_front = self.verts[t_rings[0][0]]
        p_back  = self.verts[t_rings[0][20]]
        bridge = []
        for k in (1, 2, 3):
            frac = k / 4.0
            pb = p_front.lerp(p_back, frac)
            pb.x = 0.0
            pb.z = 0.854 - 0.008 * sin(pi * frac)  # tucked cleanly at anatomical perineum.
            wb = {'pelvis': 0.72, 'thigh_r': 0.14, 'thigh_l': 0.14}
            bridge.append(self.v(pb, wb))

        r_top = [t_rings[0][i] for i in range(0, 21)] + [bridge[2], bridge[1], bridge[0]]
        l_top = [t_rings[0][i] for i in range(20, 40)] + [t_rings[0][0], bridge[0], bridge[1], bridge[2]]

        leg_zs = [
            0.822, 0.775, 0.715, 0.655, 0.602,   # thigh
            0.574, 0.548, 0.524, 0.498,          # 5-loop dense knee.
            0.456, 0.410, 0.358, 0.298, 0.232, 0.168, 0.120, 0.090,  # calf -> ankle
        ]
        N_L = 24
        for side, top_ring in ((1, r_top), (-1, l_top)):
            top_angles = []
            c_xy = Vector((side * 0.102, -0.028))
            for vid in top_ring:
                vp = self.verts[vid]
                dx = (vp.x - c_xy.x) * side
                dy = vp.y - c_xy.y
                top_angles.append(math.atan2(dx, dy) % (2.0 * pi))

            l_rings = [top_ring]
            for idx_z, z in enumerate(leg_zs):
                blend_u = smooth(0, 3, idx_z)
                ring = []
                for i in range(N_L):
                    a_uni = (2.0 * pi * i / N_L) if side > 0 else ((pi - 2.0 * pi * i / N_L) % (2.0 * pi))
                    da = (a_uni - top_angles[i] + pi) % (2.0 * pi) - pi
                    a = (top_angles[i] + da * blend_u) % (2.0 * pi)
                    p = self.leg_point(side, z, a)
                    ring.append(self.v(p, self.leg_weight(side, p)))
                l_rings.append(ring)

            for k in range(len(l_rings) - 1):
                r0, r1 = l_rings[k], l_rings[k + 1]
                for i in range(N_L):
                    j = (i + 1) % N_L
                    # Clean horizontal brief line right at top leg ring (k==0 only) -> zero jagged edge.
                    mat = 'cloth' if k == 0 else 'skin'
                    self.f((r1[i], r1[j], r0[j], r0[i]), mat)

            bot = l_rings[-1]
            ankle_ordered = bot if side > 0 else [bot[(12 - i) % N_L] for i in range(N_L)]
            self.build_foot(side, ankle_ordered)

        # --- Seamless 16-Vert Arms & Hands ---
        r_armhole = (
            [t_rings[13][7],  t_rings[14][7],  t_rings[14][8],  t_rings[14][9],
             t_rings[14][10], t_rings[14][11], t_rings[14][12], t_rings[14][13],
             t_rings[13][13], t_rings[12][13], t_rings[12][12], t_rings[12][11],
             t_rings[12][10], t_rings[12][9],  t_rings[12][8],  t_rings[12][7]]
        )
        l_armhole = (
            [t_rings[13][33], t_rings[14][33], t_rings[14][32], t_rings[14][31],
             t_rings[14][30], t_rings[14][29], t_rings[14][28], t_rings[14][27],
             t_rings[13][27], t_rings[12][27], t_rings[12][28], t_rings[12][29],
             t_rings[12][30], t_rings[12][31], t_rings[12][32], t_rings[12][33]]
        )

        arm_xs = [
            0.215, 0.248, 0.292, 0.345, 0.398,
            0.430, 0.448, 0.466, 0.484, 0.506,
            0.545, 0.592, 0.640, 0.678, 0.706,
        ]
        N_A = 16
        for side, hole in ((1, r_armhole), (-1, l_armhole)):
            a_rings = [hole]
            for xa in arm_xs:
                ring = []
                for i in range(N_A):
                    a = 2.0 * pi * i / N_A
                    p = self.arm_point(side, xa, a)
                    ring.append(self.v(p, self.arm_weight(side, p)))
                a_rings.append(ring)
            if side > 0:
                self.loft_rings(a_rings, 'skin', closed=True)
            else:
                self.loft_rings([list(reversed(r)) for r in a_rings], 'skin', closed=True)
            self.build_hand(side, a_rings[-1])

        # --- Chiseled Roman Head & Face ---
        self.build_head(t_rings[-1])

        # --- Smooth bone weights across torso/hip/groin/armpit/shoulder/knee/elbow ---
        self.smooth_body_weights(iterations=4)

    def smooth_body_weights(self, iterations=4):
        """Laplacian smoothing of bone weights across major body joints (armpits, shoulders,
        groin, hip, knees, elbows) while keeping fingers, toes, and head rigid & crisp."""
        n = len(self.verts)
        adj = [set() for _ in range(n)]
        for idx, _ in self.faces:
            m = len(idx)
            for k in range(m):
                a, b = idx[k], idx[(k + 1) % m]
                adj[a].add(b)
                adj[b].add(a)

        # Only smooth vertices in the major limb/torso transition zones (skip hands |x|>0.68, feet z<0.08, head z>1.60)
        movable = [
            i for i, p in enumerate(self.verts)
            if abs(p.x) < 0.68 and 0.08 < p.z < 1.60
        ]
        for _ in range(iterations):
            nxt = [None] * n
            for i in movable:
                nb = adj[i]
                if not nb:
                    continue
                acc = {}
                # 50% self + 50% neighbor average
                for bn, wv in self.weights[i].items():
                    acc[bn] = acc.get(bn, 0.0) + 0.50 * wv
                inv = 0.50 / len(nb)
                for j in nb:
                    for bn, wv in self.weights[j].items():
                        acc[bn] = acc.get(bn, 0.0) + inv * wv
                nxt[i] = self._norm_w(acc)
            for i in movable:
                if nxt[i] is not None:
                    self.weights[i] = nxt[i]

    def to_blender_object(self, rig, materials_fn):
        me = bpy.data.meshes.new('body')
        ob = bpy.data.objects.new('body', me)
        bpy.context.scene.collection.objects.link(ob)

        used_mats = []
        for _, m in self.faces:
            if m not in used_mats:
                used_mats.append(m)
        for m in used_mats:
            me.materials.append(materials_fn(m))

        bm = bmesh.new()
        col_layer = bm.loops.layers.float_color.new('Color')
        vs = [bm.verts.new(p) for p in self.verts]
        bm.verts.ensure_lookup_table()

        seen = set()
        for idx, m in self.faces:
            key = frozenset(idx)
            if key in seen:
                continue
            seen.add(key)
            try:
                face = bm.faces.new([vs[i] for i in idx])
            except ValueError:
                continue
            face.material_index = used_mats.index(m)
            face.smooth = True
            for loop, vi in zip(face.loops, idx):
                c = self.vcol_hint[vi]
                if m == 'cloth' and self.verts[vi].z < 1.2:
                    # Dark worn umber/charcoal subligaculum under the skirt (never pale)
                    c = (0.24, 0.19, 0.15)
                loop[col_layer] = (c[0], c[1], c[2], 1.0)

        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3], quad_method='BEAUTY')
        bm.to_mesh(me)
        bm.free()

        me.color_attributes.active_color = me.color_attributes['Color']
        me.color_attributes.render_color_index = 0

        vgroups = {}
        for vi, wdict in enumerate(self.weights):
            for bname, wval in wdict.items():
                if wval > 1e-4:
                    vg = vgroups.get(bname)
                    if vg is None:
                        vg = ob.vertex_groups.new(name=bname)
                        vgroups[bname] = vg
                    vg.add([vi], wval, 'REPLACE')

        ob.parent = rig
        mod = ob.modifiers.new('skeleton', 'ARMATURE')
        mod.object = rig
        return ob
