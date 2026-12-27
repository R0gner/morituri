"""What the figure of detail.py wears: sandals, greaves, skirt, belt, shoulders and straps, arm wraps, headband."""
import math
import bpy
import bmesh
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

sin, cos, pi = math.sin, math.cos, math.pi


def clamp(x, lo=0.0, hi=1.0):
    return lo if x < lo else (hi if x > hi else x)


def smooth(a, b, x):
    t = clamp((x - a) / (b - a))
    return t * t * (3.0 - 2.0 * t)


def gauss(d, s):
    u = d / s
    return math.exp(-0.5 * u * u)


class GearMesh:
    """Builds closed, solid, beveled armor & clothing pieces aligned to a BodyMesh."""

    def __init__(self, body_mesh):
        self.body = body_mesh
        self.verts = []
        self.faces = []
        self.weights = []
        self.vcol = []  # per-vertex base RGB hint
        # BVHTree of bare body for exact surface fitting
        self.tree = BVHTree.FromPolygons(
            body_mesh.verts,
            [f[0] for f in body_mesh.faces],
        )

    @staticmethod
    def _norm_w(w):
        items = sorted(((k, float(v)) for k, v in w.items() if v > 1e-4), key=lambda kv: -kv[1])[:4]
        tot = sum(v for _, v in items)
        if tot <= 1e-8:
            return {'pelvis': 1.0}
        return {k: v / tot for k, v in items}

    def v(self, p, w, col=(1.0, 1.0, 1.0)):
        self.verts.append(Vector(p))
        self.weights.append(self._norm_w(w))
        self.vcol.append(col)
        return len(self.verts) - 1

    def f(self, idx, mat, smooth_face=True):
        if len(set(idx)) >= 3:
            self.faces.append((tuple(idx), mat, smooth_face))

    def far(self, start, direction, most=0.35, fallback=0.08):
        """Outermost radius from `start` along unit vector `direction` to bare body skin."""
        d = Vector(direction).normalized()
        hit = self.tree.ray_cast(Vector(start) + d * most, -d, most)
        return (most - hit[3]) if hit[0] is not None else fallback

    @staticmethod
    def even(vals, times=3, closed=True):
        r = list(vals)
        n = len(r)
        for _ in range(times):
            nxt = []
            for i in range(n):
                if not closed and (i == 0 or i == n - 1):
                    nxt.append(r[i])
                else:
                    nxt.append(max(r[i], (r[(i - 1) % n] + r[i] + r[(i + 1) % n]) / 3.0))
            r = nxt
        return r

    def solid_grid(self, outer_rows, inner_rows, mat, weigh, col_out=(1.0, 1.0, 1.0),
                   col_in=(0.55, 0.52, 0.50), col_edge=None, closed_u=False, smooth_face=True,
                   include_inner=True):
        """Create a thick solid plate/cloth/strap from matching outer & inner grids [R][C].
        Set include_inner=False for flush-mounted straps/plates whose back sits inside skin/leather."""
        R, C = len(outer_rows), len(outer_rows[0])
        if col_edge is None:
            col_edge = col_out

        def eval_c(c_arg, r, j):
            return c_arg(r, j) if callable(c_arg) else c_arg

        def eval_m(m_arg, r, j):
            return m_arg(r, j) if callable(m_arg) else m_arg

        def eval_w(w_arg, p):
            return w_arg(p) if callable(w_arg) else w_arg

        o_ids = [[self.v(outer_rows[r][j], eval_w(weigh, outer_rows[r][j]), eval_c(col_out, r, j))
                  for j in range(C)] for r in range(R)]
        i_ids = [[self.v(inner_rows[r][j], eval_w(weigh, inner_rows[r][j]), eval_c(col_in, r, j))
                  for j in range(C)] for r in range(R)]

        u_end = C if closed_u else C - 1
        # Outer (and optional inner) faces
        for r in range(R - 1):
            for j in range(u_end):
                jn = (j + 1) % C
                m = eval_m(mat, r, j)
                self.f((o_ids[r][j], o_ids[r][jn], o_ids[r + 1][jn], o_ids[r + 1][j]), m, smooth_face)
                if include_inner:
                    self.f((i_ids[r][j], i_ids[r + 1][j], i_ids[r + 1][jn], i_ids[r][jn]), m, smooth_face)

        # Top & bottom thickness rims (always kept so edges look solid & beveled)
        for j in range(u_end):
            jn = (j + 1) % C
            m0 = eval_m(mat, 0, j)
            m1 = eval_m(mat, R - 2, j)
            self.f((o_ids[0][j], i_ids[0][j], i_ids[0][jn], o_ids[0][jn]), m0, smooth_face)
            self.f((o_ids[R - 1][j], o_ids[R - 1][jn], i_ids[R - 1][jn], i_ids[R - 1][j]), m1, smooth_face)

        # Left & right side thickness rims
        if not closed_u:
            for r in range(R - 1):
                ml = eval_m(mat, r, 0)
                mr = eval_m(mat, r, C - 2)
                self.f((o_ids[r][0], o_ids[r + 1][0], i_ids[r + 1][0], i_ids[r][0]), ml, smooth_face)
                self.f((o_ids[r][C - 1], i_ids[r][C - 1], i_ids[r + 1][C - 1], o_ids[r + 1][C - 1]), mr, smooth_face)

    def rivet(self, at, normal, weigh, r=0.0065, h=0.0045, mat='iron', n=5, col=(0.95, 0.96, 1.0)):
        """Solid low-domed rivet/stud embedded slightly into the armor surface."""
        N = Vector(normal).normalized()
        U = N.orthogonal().normalized()
        W = N.cross(U)
        p0 = Vector(at)
        w = weigh(p0) if callable(weigh) else weigh

        def mk_ring(rad_k, dist, c_mul):
            c = tuple(x * c_mul for x in col)
            return [
                self.v(p0 + N * dist + (U * cos(2 * pi * k / n) + W * sin(2 * pi * k / n)) * rad_k, w, c)
                for k in range(n)
            ]

        r0 = mk_ring(r, -0.0022, 0.65)
        r1 = mk_ring(r * 0.84, h * 0.58, 0.92)
        tip = self.v(p0 + N * h, w, col)
        for k in range(n):
            m = (k + 1) % n
            self.f((r0[k], r0[m], r1[m], r1[k]), mat, True)
            self.f((r1[k], r1[m], tip), mat, True)

    def buckle_frame(self, center, normal, tangent_x, weigh, rx=0.014, rz=0.011, thick=0.004, mat='bronze'):
        """Small solid rectangular/oval strap buckle with pin."""
        N = Vector(normal).normalized()
        X = Vector(tangent_x).normalized()
        Z = N.cross(X).normalized()
        c = Vector(center)
        w = weigh(c) if callable(weigh) else weigh
        # Build 4 bars of a small buckle frame as a closed hoop
        pts = [(-rx, -rz), (rx, -rz), (rx, rz), (-rx, rz)]
        rings = []
        for ox, oz in pts:
            # 4-corner cross section of the bar
            p_mid = c + X * ox + Z * oz
            out_d = (X * (ox / max(rx, 1e-4)) + Z * (oz / max(rz, 1e-4))).normalized()
            r_sec = [
                p_mid - out_d * (thick * 0.45) - N * (thick * 0.3),
                p_mid + out_d * (thick * 0.55) - N * (thick * 0.3),
                p_mid + out_d * (thick * 0.55) + N * (thick * 0.7),
                p_mid - out_d * (thick * 0.45) + N * (thick * 0.7),
            ]
            rings.append([self.v(p, w, (0.92, 0.88, 0.82)) for p in r_sec])
        for k in range(4):
            kn = (k + 1) % 4
            for j in range(4):
                jn = (j + 1) % 4
                self.f((rings[k][j], rings[k][jn], rings[kn][jn], rings[kn][j]), mat, False)

    # ------------------------------------------------------------ 1. Caligae Sandals (Sole + Straps + Shin Lacing)

    def build_sandals(self):
        """Contoured multi-layer leather sandals (caligae) with arch-following sole,
        heel cup, forefoot & instep straps, bronze studs, and crossed shin lacing."""
        for s in (1, -1):
            foot_w = lambda p, s=s: self.body.foot_weight(s, p)

            # --- Contoured anatomical leather sole (follows heel, hollow arch, broad ball, curved toes) ---
            # Parameterize sole perimeter with 28 smooth points in (x_abs, y)
            n_per = 22
            perim = []
            for k in range(n_per):
                a = 2.0 * pi * k / n_per
                ca, sa = cos(a), sin(a)  # ca=+1 front toes, -1 heel; sa=+1 outer, -1 inner
                u = ca
                # Front of sole curves generously (+7mm) to cradle all 5 sculpted toes safely.
                slant = -0.022 * sa * max(0.0, ca)
                y = -0.005 + 0.142 * u + slant
                if ca > 0.30:
                    y += 0.009 * (ca ** 2)
                if ca < -0.5:
                    y -= 0.005 * ((-ca) ** 2)
                w_half = 0.055 * smooth(-0.30, 0.55, u) + 0.037 * (1.0 - smooth(-0.30, 0.55, u))
                # Slight medial arch waist curve on inner side (sa < 0)
                if sa < 0:
                    w_half -= 0.010 * gauss(u + 0.10, 0.35)
                cx = 0.118 + 0.011 * smooth(-0.4, 0.75, u)
                x = cx + w_half * sa
                perim.append((x, y))

            # Stacked beveled sole layers: bottom worn tread -> mid edge -> upper welt rim -> insole deck
            z_layers = [
                (-0.009, 0.93, (0.52, 0.46, 0.42)),  # bottom tread edge (slightly bevelled in)
                (-0.006, 1.00, (0.72, 0.64, 0.56)),  # lower outsole
                ( 0.000, 1.02, (0.98, 0.88, 0.76)),  # stitched leather welt highlight
                ( 0.0035, 0.96, (0.68, 0.58, 0.50)), # top insole bevel
            ]
            sole_rings = []
            for zl, sc, col in z_layers:
                ring = []
                for x_abs, y in perim:
                    cx = 0.118 + 0.011 * smooth(-0.05, 0.09, y)
                    xa = cx + (x_abs - cx) * sc
                    # Subtle anatomical arch lift under sole instep? Keep outsole nearly flat on sand.
                    zp = zl + (0.0025 * gauss(y + 0.025, 0.035) if zl > 0 else 0.0)
                    p = Vector((s * xa, y, zp))
                    ring.append(self.v(p, foot_w(p), col))
                sole_rings.append(ring)

            if s > 0:
                for k in range(len(sole_rings) - 1):
                    r0, r1 = sole_rings[k], sole_rings[k + 1]
                    for i in range(n_per):
                        j = (i + 1) % n_per
                        self.f((r0[i], r0[j], r1[j], r1[i]), 'leather', False)
            else:
                for k in range(len(sole_rings) - 1):
                    r0, r1 = sole_rings[k], sole_rings[k + 1]
                    for i in range(n_per):
                        j = (i + 1) % n_per
                        self.f((r0[i], r1[i], r1[j], r0[j]), 'leather', False)

            # Cap top and bottom of sole cleanly (with central spine quads -> 100% closed)
            for is_top, ring, z_c, col in ((False, sole_rings[0], -0.009, (0.45, 0.40, 0.36)),
                                           (True,  sole_rings[-1], 0.0035, (0.62, 0.54, 0.46))):
                for k in range(1, n_per // 2 - 1):
                    a0, a1 = ring[k], ring[k + 1]
                    b0, b1 = ring[n_per - k], ring[n_per - k - 1]
                    quad = (a0, a1, b1, b0) if (is_top == (s > 0)) else (a0, b0, b1, a1)
                    self.f(quad, 'leather', False)
                t0 = (ring[0], ring[1], ring[n_per - 1])
                t1 = (ring[n_per // 2 - 1], ring[n_per // 2], ring[n_per // 2 + 1])
                self.f(t0 if (is_top == (s > 0)) else t0[::-1], 'leather', False)
                self.f(t1 if (is_top == (s > 0)) else t1[::-1], 'leather', False)

            # --- Heel Counter (thick molded leather cup around calcaneus heel) ---
            heel_z = [0.003, 0.024, 0.048, 0.064]
            n_h = 11
            h_out, h_in = [], []
            for zi, z in enumerate(heel_z):
                c = Vector((s * 0.116, -0.082, z))
                # Arc strictly around back of heel: -90 deg to +90 deg around -Y so front rim never sticks out when heel lifts.
                ro, ri = [], []
                for k in range(n_h):
                    ang = math.radians(-88 + 176 * k / (n_h - 1))
                    wdir = Vector((s * sin(ang), -cos(ang), 0.0))
                    r_skin = self.far(c, wdir, 0.10, 0.038)
                    th = 0.0048 if zi < 3 else 0.0030
                    ro.append(c + wdir * (r_skin + th))
                    ri.append(c + wdir * (r_skin - 0.001))
                h_out.append(ro)
                h_in.append(ri)
            if s > 0:
                self.solid_grid(h_out, h_in, 'leather', foot_w, col_out=(0.88, 0.78, 0.68), col_in=(0.50, 0.44, 0.38), include_inner=False)
            else:
                self.solid_grid([list(reversed(r)) for r in h_out], [list(reversed(r)) for r in h_in],
                                'leather', foot_w, col_out=(0.88, 0.78, 0.68), col_in=(0.50, 0.44, 0.38), include_inner=False)

            # --- 3 Contoured Caligae Arch/Forefoot Straps + Central Dorsal Spine Strap ---
            strap_ys = [(0.055, 0.011, 0.0044), (0.018, 0.012, 0.0048), (-0.024, 0.013, 0.0048)]
            for y0, half_w, thick in strap_ys:
                rows_o, rows_i = [], []
                for dy in (-half_w, 0.0, half_w):
                    yy = y0 + dy
                    c = Vector((s * 0.123, yy, 0.004))
                    # Clamp outer/inner anchor points strictly to sole welt width so straps stay flush even when foot bends.
                    u_est = clamp((yy + 0.005) / 0.142, -1.0, 1.0)
                    w_max = 0.052 * smooth(-0.30, 0.55, u_est) + 0.036 * (1.0 - smooth(-0.30, 0.55, u_est))
                    ro, ri = [], []
                    for k in range(9):
                        ang = pi * k / 8.0
                        wdir = Vector((s * cos(ang), 0.0, sin(ang)))
                        r_sk = min(self.far(c, wdir, 0.11, 0.040), w_max if k in (0, 8) else 0.085)
                        t_ex = thick * (1.15 if dy == 0.0 else 0.80)
                        p_o = c + wdir * (r_sk + t_ex)
                        p_i = c + wdir * max(0.01, r_sk - 0.0015)
                        if k in (0, 8):
                            # Anchor bottom strap tips flush into the leather sole welt.
                            p_o.z = 0.001
                            p_i.z = 0.000
                        ro.append(p_o)
                        ri.append(p_i)
                    rows_o.append(ro)
                    rows_i.append(ri)
                if s > 0:
                    self.solid_grid(rows_o, rows_i, 'leather', foot_w, col_out=(0.95, 0.84, 0.72), include_inner=False)
                else:
                    self.solid_grid([list(reversed(r)) for r in rows_o], [list(reversed(r)) for r in rows_i],
                                    'leather', foot_w, col_out=(0.95, 0.84, 0.72), include_inner=False)
                p_st = rows_o[1][1]
                self.rivet(p_st, Vector((s * 0.85, 0.0, 0.5)), foot_w, r=0.0045, h=0.0032, mat='bronze', n=5)

            # Central dorsal strap connecting forefoot strap up the instep to ankle.
            ds_o, ds_i = [], []
            for yi in range(6):
                y = 0.056 - 0.095 * yi / 5.0
                ro, ri = [], []
                for dx in (-0.008, 0.0, 0.008):
                    cx = s * (0.123 + dx)
                    hit = self.tree.ray_cast(Vector((cx, y, 0.25)), Vector((0, 0, -1)), 0.25)
                    z_sk = hit[0].z if hit[0] is not None else (0.025 + 0.045 * yi / 5.0)
                    th = 0.0055 if dx == 0.0 else 0.0035
                    ro.append(Vector((cx, y, z_sk + th)))
                    ri.append(Vector((cx, y, z_sk - 0.001)))
                ds_o.append(ro)
                ds_i.append(ri)
            if s > 0:
                self.solid_grid(ds_o, ds_i, 'leather', foot_w, col_out=(0.92, 0.82, 0.70), include_inner=False)
            else:
                self.solid_grid([list(reversed(r)) for r in ds_o], [list(reversed(r)) for r in ds_i],
                                'leather', foot_w, col_out=(0.92, 0.82, 0.70), include_inner=False)

            # --- Crossed Caligae Ankle & Lower-Shin Lacing Straps (z = 0.072..0.158) ---
            shin_w = lambda p, s=s: self.body.leg_weight(s, p)
            for z_base, slope in ((0.088, 0.022), (0.092, -0.022), (0.132, 0.018), (0.136, -0.018)):
                n_s = 12
                so, si = [], []
                for dz in (-0.0065, 0.0065):
                    ro, ri = [], []
                    for k in range(n_s):
                        a = 2.0 * pi * k / n_s
                        z_here = z_base + dz + slope * sin(a)
                        c = Vector((s * 0.116, -0.081, z_here))
                        wdir = Vector((s * sin(a), cos(a), 0.0))
                        r_sk = self.far(c, wdir, 0.10, 0.040)
                        ro.append(c + wdir * (r_sk + 0.0048))
                        ri.append(c + wdir * (r_sk - 0.001))
                    so.append(ro)
                    si.append(ri)
                if s > 0:
                    self.solid_grid(so, si, 'leather', shin_w, col_out=(0.88, 0.76, 0.66), closed_u=True, include_inner=False)
                else:
                    self.solid_grid([list(reversed(r)) for r in so], [list(reversed(r)) for r in si],
                                    'leather', shin_w, col_out=(0.88, 0.76, 0.66), closed_u=True, include_inner=False)

    # ------------------------------------------------------------ 2. Sculpted Solid Bronze Greaves (Ocreae)

    def build_greaves(self):
        """Thick, beveled, anatomical bronze greaves with raised central tibial crest,
        flared knee-guard dome, battle dents, and two rear leather straps with buckles."""
        for s in (1, -1):
            cname = 'calf_r' if s > 0 else 'calf_l'
            gw = {cname: 1.0}

            # Z stations from ankle rim (0.145) up to anatomical curved patella lip (0.538 — hugs lower knee cleanly even at 95 deg bend)
            z_prof = [
                (0.145, 1.62, 0.008, 0.003, 0.0040),
                (0.165, 1.66, 0.009, 0.005, 0.0000),
                (0.240, 1.72, 0.009, 0.007, 0.0000),
                (0.340, 1.76, 0.010, 0.008, 0.0000),
                (0.435, 1.70, 0.010, 0.007, 0.0000),
                (0.492, 1.50, 0.010, 0.007, 0.0010),
                (0.520, 1.18, 0.010, 0.008, 0.0015),
                (0.538, 0.72, 0.009, 0.005, 0.0005),  # contoured anatomical lip hugging lower patella.
            ]
            n_c = 15
            g_out, g_in = [], []
            for zi, (z, half_a, clr, ridge, flare) in enumerate(z_prof):
                # Center tracks leg axis smoothly
                cy = -0.081 + 0.043 * smooth(0.14, 0.54, z)
                c = Vector((s * 0.116, cy, z))
                angles = [-half_a + 2.0 * half_a * k / (n_c - 1) for k in range(n_c)]
                ways = [Vector((s * sin(a), cos(a), 0.0)) for a in angles]
                rs = self.even([min(0.10, self.far(c, w, 0.13, 0.052)) for w in ways], times=3, closed=False)

                ro, ri = [], []
                for k, (a, w, r_sk) in enumerate(zip(angles, ways, rs)):
                    # Crisp central raised shin keel/crest at a=0
                    keel = ridge * (max(0.0, cos(a * 2.2)) ** 3)
                    # Raised rolled edge border on sides (k=0, n_c-1) and top/bottom
                    edge_bead = 0.0030 if (k in (0, n_c - 1) or zi in (0, len(z_prof) - 1)) else 0.0
                    # Authentic battle dent on right shin (s>0, zi=3, k=5) & left upper shin (s<0, zi=4, k=10).
                    dent = 0.0
                    if s > 0 and zi == 3 and k in (4, 5, 6):
                        dent = -0.0055 if k == 5 else -0.0025
                    elif s < 0 and zi == 4 and k in (9, 10, 11):
                        dent = -0.0050 if k == 10 else -0.0022
                    # Subtle arched top dome (only +7mm so it never forms a shark-fin spike when knee bends)
                    dz = 0.007 * (cos(a * 1.1) ** 2) * smooth(0.48, 0.538, z)
                    thick = 0.0048 + edge_bead
                    p_out = c + w * (r_sk + clr + keel + flare + edge_bead + dent) + Vector((0, 0, dz))
                    p_in  = c + w * (r_sk + clr - thick + keel * 0.4 + flare * 0.5 + dent * 0.6) + Vector((0, 0, dz))
                    ro.append(p_out)
                    ri.append(p_in)
                g_out.append(ro)
                g_in.append(ri)

            def greave_col(r, j):
                # Subtle worn patina: brighter central keel & rolled rims, darker recessed flanks & dent.
                mid = (n_c - 1) * 0.5
                d_mid = abs(j - mid) / mid
                bright = 1.00 if (r in (0, len(z_prof) - 1) or j in (0, n_c - 1) or d_mid < 0.18) else 0.84
                if (s > 0 and r == 3 and j == 5) or (s < 0 and r == 4 and j == 10):
                    bright = 0.62  # battle dent shadow.
                return (bright, bright * 0.96, bright * 0.90)

            if s > 0:
                self.solid_grid(g_out, g_in, 'bronze', gw, col_out=greave_col, col_in=(0.45, 0.38, 0.30))
            else:
                self.solid_grid([list(reversed(r)) for r in g_out], [list(reversed(r)) for r in g_in],
                                'bronze', gw, col_out=lambda r, j: greave_col(r, n_c - 1 - j),
                                col_in=(0.45, 0.38, 0.30))

            # Iron rivets flanking the knee-guard rim & side strap anchors
            for zi in (1, 4, 6):
                for side_k in (1, n_c - 2):
                    pt = g_out[zi][side_k]
                    a = -z_prof[zi][1] + 2.0 * z_prof[zi][1] * side_k / (n_c - 1)
                    nrm = Vector((s * sin(a), cos(a), 0.1))
                    self.rivet(pt, nrm, gw, r=0.0045, h=0.0032, mat='iron', n=6)

            # --- Two Solid Rear Leather Fastening Straps + Outer Buckles ---
            for z_st in (0.235, 0.435):
                cy = -0.081 + 0.043 * smooth(0.14, 0.54, z_st)
                n_b = 11
                so, si = [], []
                for dz in (-0.011, 0.0, 0.011):
                    c = Vector((s * 0.116, cy, z_st + dz))
                    ro, ri = [], []
                    for k in range(n_b):
                        # Wrap behind the calf from outer side (+95 deg) around back (180 deg) to inner (-95 deg)
                        ang = math.radians(92 + 176 * k / (n_b - 1))
                        wdir = Vector((s * sin(ang), cos(ang), 0.0))
                        r_sk = self.far(c, wdir, 0.13, 0.062)
                        th = 0.0055 if dz == 0.0 else 0.0035
                        ro.append(c + wdir * (r_sk + th + 0.002))
                        ri.append(c + wdir * (r_sk - 0.001))
                    so.append(ro)
                    si.append(ri)
                if s > 0:
                    self.solid_grid(so, si, 'leather', gw, col_out=(0.86, 0.76, 0.66), include_inner=False)
                else:
                    self.solid_grid([list(reversed(r)) for r in so], [list(reversed(r)) for r in si],
                                    'leather', gw, col_out=(0.86, 0.76, 0.66), include_inner=False)
                # Small bronze buckle on the outer side of the calf.
                p_bk = so[1][1]
                self.buckle_frame(p_bk, Vector((s * 0.95, -0.30, 0.0)), Vector((0, 1, 0)), gw, rx=0.009, rz=0.011, thick=0.003, mat='bronze')

    # ------------------------------------------------------------ 3. Pleated Gladiator Skirt + Pteruges (Anti-Pierce)

    def build_skirt(self):
        """Deeply pleated `team` cloth skirt + thick beveled `leather` pteruges with `bronze` tips.
        Designed with generous flare & strong directional thigh weights so lifting a thigh
        100 deg forward, 55 deg sideways, or sitting knees-to-chest NEVER pierces the skirt."""
        N = 48
        MID = Vector((0.0, -0.024, 0.0))

        # Measure body radius at waist/belt bottom (z=1.00) and mid-hip (z=0.88)
        ways = [Vector((sin(2 * pi * i / N), cos(2 * pi * i / N), 0.0)) for i in range(N)]
        r_top = self.even([max(0.145, self.far(MID + Vector((0, 0, 1.005)), w, 0.32, 0.15)) for w in ways], times=4)
        r_hip = self.even([max(0.165, self.far(MID + Vector((0, 0, 0.885)), w, 0.34, 0.17)) for w in ways], times=4)

        def skirt_pos(i_float, v, extra_off=0.0):
            """i_float in [0, N), v in [0 (belt bottom z=1.008) . 1 (hem z=0.688)]."""
            idx = int(math.floor(i_float)) % N
            frac = i_float - math.floor(i_float)
            i2 = (idx + 1) % N
            w = ways[idx].lerp(ways[i2], frac).normalized()
            r0 = (r_top[idx] * (1.0 - frac) + r_top[i2] * frac) + 0.012
            # Generous outward flare over hips & thighs so thighs lift cleanly without piercing or kinking.
            rh = (r_hip[idx] * (1.0 - frac) + r_hip[i2] * frac) + 0.034
            r1 = max(rh + 0.054, r0 + 0.092)
            r = r0 + (r1 - r0) * (v ** 0.66) + extra_off
            side_lift = 0.016 * (w.x * w.x) * v
            z = 1.008 - 0.316 * v + side_lift
            return MID + w * r + Vector((0.0, 0.0, z))

        def skirt_weight(p):
            """Smooth progressive thigh-following weights: drapes cleanly over a 100-deg lifted thigh
            WITHOUT piercing AND WITHOUT kinking up above the belt."""
            v_drop = clamp((1.008 - p.z) / 0.30)
            k_leg = 0.85 * smooth(0.06, 0.76, v_drop)
            if p.y > -0.02:
                k_leg = min(0.89, k_leg * 1.06)
            s_r = smooth(-0.045, 0.045, p.x)
            return self._norm_w({
                'pelvis': 1.0 - k_leg,
                'thigh_r': k_leg * s_r,
                'thigh_l': k_leg * (1.0 - s_r),
            })

        # --- Deeply Pleated Solid `team` Cloth Skirt (12 crisp undulating pleats) ---
        vs = [0.0, 0.18, 0.40, 0.64, 0.86, 1.0]
        sk_out, sk_in = [], []
        for vi, v in enumerate(vs):
            ro, ri = [], []
            for i in range(N):
                ang = 2.0 * pi * i / N
                # 12 rich sinusoidal folds deepening smoothly toward the hem + subtle natural asymmetry
                fold = (0.0125 * cos(12.0 * ang) + 0.003 * sin(5.0 * ang + 0.7)) * (v ** 0.85)
                # Subtle worn battle nick at hem on right-front pleat (i==11, vi==5)
                nick = 0.014 if (vi == len(vs) - 1 and i in (11, 41)) else 0.0
                p_out = skirt_pos(i, v, fold) + Vector((0, 0, nick))
                # Solid cloth thickness (4.5mm hem, 3.5mm body)
                w = ways[i]
                th = 0.0050 if vi == len(vs) - 1 else 0.0038
                p_in = p_out - w * th
                ro.append(p_out)
                ri.append(p_in)
            sk_out.append(ro)
            sk_in.append(ri)

        def pleat_col(r, j):
            # Brighter pleat crests, deeper shadowed fold valleys, slightly darker dusty hem.
            ang = 2.0 * pi * j / N
            crest = 0.5 + 0.5 * cos(12.0 * ang)
            v = vs[r]
            shade = (0.68 + 0.32 * crest) * (0.86 + 0.14 * (1.0 - v * 0.4))
            return (shade, shade * 0.96, shade * 0.94)

        self.solid_grid(sk_out, sk_in, 'team', skirt_weight, col_out=pleat_col, col_in=(0.55, 0.50, 0.48), closed_u=True)

        # --- 10 Thick Beveled Leather Pteruges Straps with Embossed Bronze End-Plates & Iron Studs ---
        # Narrow & crisp so vibrant `team` color pleats shine wide between them (especially from above)
        n_straps = 10
        for si in range(n_straps):
            # Offset so straps sit cleanly between major pleats
            c_idx = (si + 0.5) * (N / n_straps)
            ang_c = 2.0 * pi * c_idx / N
            # Slightly varied strap length for worn, hand-made look
            v_end = 0.90 + 0.03 * sin(si * 2.1)
            v_list = [0.0, 0.25, 0.52, 0.73, 0.77, v_end]
            # 3 columns across strap: left bevel, center ridge, right bevel
            q_list = [-0.62, 0.0, 0.62]
            po, pi_g = [], []
            for vi, v in enumerate(v_list):
                ro, ri = [], []
                for qi, q in enumerate(q_list):
                    idx_f = (c_idx + q) % N
                    ang = 2.0 * pi * idx_f / N
                    fold = (0.0125 * cos(12.0 * ang) + 0.003 * sin(5.0 * ang + 0.7)) * (v ** 0.85)
                    # Lift outside skirt pleats cleanly (+12mm clearance + bevel crown at center)
                    off_out = max(fold, 0.005 * v) + 0.011 + (0.0035 if qi == 1 else 0.0)
                    # Bronze tip plate is slightly thicker & proudly raised.
                    if vi >= 4:
                        off_out += 0.0022
                    p_o = skirt_pos(idx_f, v, off_out)
                    w_dir = Vector((sin(ang), cos(ang), 0.0))
                    p_i = p_o - w_dir * (0.0055 if qi == 1 else 0.0030)
                    ro.append(p_o)
                    ri.append(p_i)
                po.append(ro)
                pi_g.append(ri)

            def strap_mat(r, j):
                return 'bronze' if r >= 3 else 'leather'

            def strap_col(r, j):
                if r >= 3:
                    return (0.98, 0.94, 0.88) if j == 1 else (0.78, 0.74, 0.68)
                return (0.95, 0.86, 0.78) if j == 1 else (0.72, 0.64, 0.56)

            self.solid_grid(po, pi_g, strap_mat, skirt_weight, col_out=strap_col, col_in=(0.48, 0.42, 0.36))

            # Rivet stud on each bronze end-tab & upper leather strap.
            for r_riv, m_riv in ((1, 'bronze'), (4, 'iron')):
                pt = po[r_riv][1]
                nrm = Vector((sin(ang_c), cos(ang_c), 0.0))
                self.rivet(pt, nrm, skirt_weight, r=0.0055, h=0.0038, mat=m_riv, n=6)

    # ------------------------------------------------------------ 4. Broad Belt (Balteus) with Plates, Studs & Buckle

    def build_belt(self):
        """Commanding 11cm broad leather gladiator belt with rolled borders, 7 embossed bronze
        plates, iron studs, and an ornate multi-layered Roman buckle medallion in front."""
        N = 32
        MID = Vector((0.0, -0.012, 0.0))

        def waist_ring(z, off):
            ways = [Vector((sin(2 * pi * i / N), cos(2 * pi * i / N), 0.0)) for i in range(N)]
            c = MID + Vector((0.0, 0.0, z))
            r = self.even([max(0.135, self.far(c, w, 0.30, 0.145)) for w in ways], times=4)
            return [c + w * (k + off) for w, k in zip(ways, r)], ways

        # Exact torso weight so belt NEVER pulls away from lower back when lying flat or twisting.
        belt_w = lambda p: self.body.torso_weight(p)

        # Solid rolled leather belt base (z = 0.992..1.104): tucked snugly into skin at top & bottom.
        z_spec = [
            (0.990, 0.004, -0.008),  # bottom tuck (zero gap)
            (0.998, 0.022,  0.002),  # lower rolled leather welt
            (1.012, 0.025,  0.004),  # lower bevel
            (1.048, 0.026,  0.004),  # mid belt body
            (1.084, 0.025,  0.004),  # upper bevel
            (1.098, 0.022,  0.002),  # upper rolled leather welt
            (1.106, 0.004, -0.008),  # top tuck (zero gap)
        ]
        b_out, b_in = [], []
        ways_ref = None
        for z, off_o, off_i in z_spec:
            ro, ways_ref = waist_ring(z, off_o)
            ri, _ = waist_ring(z, off_i)
            b_out.append(ro)
            b_in.append(ri)

        def belt_col(r, j):
            # Subtle brighter rolled borders, darker worn waist grooves
            return (0.65, 0.58, 0.52) if r in (0, 6) else ((1.0, 0.92, 0.84) if r in (1, 5) else (0.86, 0.78, 0.70))

        self.solid_grid(b_out, b_in, 'leather', belt_w, col_out=belt_col, col_in=(0.45, 0.40, 0.35), closed_u=True, include_inner=False)

        # --- 7 Embossed Rectangular Bronze Belt Plates + 4 Iron Studs Each. ---
        plate_centers = [4, 8, 12, 16, 20, 24, 28]
        for ci in plate_centers:
            po, pi_g = [], []
            cols = [(ci + d) % N for d in (-1, 0, 1)]
            for r_idx, extra in ((1, 0.0015), (2, 0.0062), (4, 0.0062), (5, 0.0015)):
                ro, ri = [], []
                for k_c, col_i in enumerate(cols):
                    w = ways_ref[col_i]
                    base_p = b_out[r_idx][col_i]
                    ex = extra * (0.55 if k_c in (0, 2) else 1.0)
                    ro.append(base_p + w * ex)
                    ri.append(base_p - w * 0.002)
                po.append(ro)
                pi_g.append(ri)

            def p_col(r, j):
                edge = (r in (0, 3) or j in (0, 2))
                return (0.72, 0.68, 0.62) if edge else (0.98, 0.94, 0.88)

            self.solid_grid(po, pi_g, 'bronze', belt_w, col_out=p_col, col_in=(0.45, 0.40, 0.35), include_inner=False)
            # 2 crisp iron rivets per belt plate (top & bottom center)
            for rr in (1, 2):
                pt = po[rr][1]
                nrm = ways_ref[cols[1]]
                self.rivet(pt, nrm, belt_w, r=0.0052, h=0.0040, mat='iron', n=5)

        # --- Heroic Ornate Front Bronze Buckle Medallion (multi-tiered concentric boss + iron rivets) ---
        front_c = b_out[3][0]
        # Build 6 concentric circular rings protruding cleanly forward (+Y) from belt front
        n_bk = 18
        tiers = [
            (0.056, 0.052, -0.004, 'bronze', (0.65, 0.60, 0.52)),  # embedded base rim
            (0.056, 0.052,  0.007, 'bronze', (0.98, 0.94, 0.88)),  # outer raised bevel ring
            (0.046, 0.043,  0.011, 'bronze', (0.95, 0.90, 0.82)),  # inner ring ridge
            (0.040, 0.037,  0.006, 'bronze', (0.58, 0.52, 0.45)),  # recessed concentric shadow channel.
            (0.032, 0.030,  0.015, 'bronze', (0.98, 0.94, 0.88)),  # central raised umbo dome
            (0.016, 0.015,  0.021, 'bronze', (1.00, 0.98, 0.94)),  # dome highlight
        ]
        bk_rings = []
        for rx, rz, dy, _, col in tiers:
            ring = []
            for k in range(n_bk):
                a = 2.0 * pi * k / n_bk
                # Subtle battle nick on upper-right buckle rim (k==3)
                dn = -0.0045 if (rx > 0.045 and k == 3) else 0.0
                p = front_c + Vector((rx * cos(a), dy + dn, rz * sin(a)))
                # Curve slightly backward around waist curvature
                p.y -= 0.0055 * (cos(a) ** 2)
                ring.append(self.v(p, belt_w(p), col))
            bk_rings.append(ring)
        for t_i in range(len(bk_rings) - 1):
            r0, r1 = bk_rings[t_i], bk_rings[t_i + 1]
            for k in range(n_bk):
                m = (k + 1) % n_bk
                self.f((r0[k], r0[m], r1[m], r1[k]), 'bronze', True)
        tip_v = self.v(front_c + Vector((0, 0.023, 0)), belt_w(front_c), (1.0, 0.98, 0.94))
        back_v = self.v(front_c + Vector((0, -0.004, 0)), belt_w(front_c), (0.4, 0.35, 0.3))
        for k in range(n_bk):
            m = (k + 1) % n_bk
            self.f((bk_rings[-1][k], bk_rings[-1][m], tip_v), 'bronze', True)
            self.f((back_v, bk_rings[0][m], bk_rings[0][k]), 'bronze', True)
        # 4 iron cardinal rivets on the buckle ring.
        for ang_d in (45, 135, 225, 315):
            a = math.radians(ang_d)
            rp = front_c + Vector((0.049 * cos(a), 0.008 - 0.004 * (cos(a) ** 2), 0.046 * sin(a)))
            self.rivet(rp, Vector((0.2 * cos(a), 1.0, 0.2 * sin(a))), belt_w, r=0.0050, h=0.0040, mat='iron', n=6)

    # ------------------------------------------------------------ 5. Right Galerus (Single Shoulder Guard) + Straps + Left Draped Team Mantle

    def build_shoulders_and_harness(self):
        """Iconic asymmetric gladiator upper gear:
          - RIGHT shoulder (+X): a bronze-rimmed `team` plate that lies on the shoulder, over two lames
          - CHEST/BACK: Thick beveled leather harness straps anchoring the galerus across chest & back
            to a bronze buckle ring on the left flank + side stabilizing strap.
          - LEFT shoulder (-X): Draped `team` cloth shoulder sash/mantle fastened with a bronze fibula brooch
            (NOT a second armored shoulder guard — keeps authentic single-galerus silhouette while keeping
            top-down `team` color >= 0.59 m wide.)."""

        # --- A. RIGHT SHOULDER: one curved plate over two lames ---
        # The same weights everywhere, so it stays stiff: it goes with the collarbone and leans a little with the arm.
        gal_w = {'clavicle_r': 0.84, 'upperarm_r': 0.16}

        # From the outer edge over the upper arm (v = 0) to the inner edge beside the neck (v = 1), lying on the shoulder
        nu, nv = 13, 7
        spans = [math.radians(74 - 16 * vi / (nv - 1)) for vi in range(nv)]
        middles = [Vector((0.292 - 0.150 * vi / (nv - 1), -0.058 + 0.010 * vi / (nv - 1), 1.450)) for vi in range(nv)]
        ways = [[Vector((0.0, sin(s * (1.0 - 2.0 * ui / (nu - 1))), cos(s * (1.0 - 2.0 * ui / (nu - 1))))) for ui in range(nu)] for s in spans]
        far = [[self.far(middles[vi], ways[vi][ui], 0.16, 0.075) for ui in range(nu)] for vi in range(nv)]
        # A plate does not follow each muscle
        for _ in range(4):
            far = [[max(far[r][j], sum(far[y][x] for y in range(max(0, r - 1), min(nv, r + 2)) for x in range(max(0, j - 1), min(nu, j + 2)))
                        / ((min(nv, r + 2) - max(0, r - 1)) * (min(nu, j + 2) - max(0, j - 1)))) for j in range(nu)] for r in range(nv)]
        gal_o, gal_i = [], []
        for vi in range(nv):
            v = vi / (nv - 1)
            ro, ri = [], []
            for ui in range(nu):
                way = ways[vi][ui]
                ridge = 0.0055 * gauss(ui / (nu - 1) - 0.5, 0.10)
                border = 0.0040 if (vi in (0, nv - 1) or ui in (0, nu - 1)) else 0.0
                dent = -0.0055 if (vi == 4 and ui == 3) else (-0.0025 if (vi in (3, 4, 5) and ui in (2, 3, 4)) else 0.0)
                # The edge beside the neck turns up a little
                lip = 0.005 * v ** 4 * max(0.0, way.z)
                p_out = middles[vi] + way * (far[vi][ui] + 0.024 + ridge + border + dent + lip)
                ro.append(p_out)
                ri.append(p_out - way * (0.0065 + border))
            gal_o.append(ro)
            gal_i.append(ri)

        def gal_mat(r, j):
            if r == 0 or r == nv - 2 or j == 0 or j == nu - 2:
                return 'bronze'
            return 'team'

        def gal_col(r, j):
            if r == 4 and j == 3:
                return (0.62, 0.58, 0.55)
            if r in (0, nv - 1) or j in (0, nu - 1):
                return (0.98, 0.94, 0.88)
            return (0.96, 0.94, 0.92)

        self.solid_grid(gal_o, gal_i, gal_mat, gal_w, col_out=gal_col, col_in=(0.45, 0.38, 0.32))

        for vi, ui in ((1, 1), (1, 6), (1, 11), (5, 1), (5, 6), (5, 11), (3, 1), (3, 11)):
            pt = gal_o[vi][ui]
            nrm = (gal_o[vi][ui] - gal_i[vi][ui]).normalized()
            self.rivet(pt, nrm, gal_w, r=0.0052, h=0.0040, mat='iron', n=5)

        # --- Two Thick Overlapping Deltoid Shoulder Lames below the Galerus (`team` + `bronze` edge) ---
        for k in range(2):
            lame_w = {'clavicle_r': 0.22 if k == 0 else 0.05, 'upperarm_r': 0.78 if k == 0 else 0.95}
            x0 = 0.242 + 0.048 * k
            x1 = x0 + 0.066
            lo, li = [], []
            for vi, v in enumerate((0.0, 0.45, 0.82, 1.0)):
                xa = x0 + (x1 - x0) * v
                c = Vector((xa, -0.064, 1.452))
                ro, ri = [], []
                for ui in range(11):
                    a = math.radians(-105 + 210 * ui / 10.0)
                    wdir = Vector((0.0, sin(a), cos(a)))
                    r_sk = self.far(c, wdir, 0.14, 0.066)
                    clr = 0.016 + 0.008 * v - 0.003 * k
                    th = 0.0060 if vi == 3 else 0.0045
                    p_o = c + wdir * (r_sk + clr)
                    p_i = c + wdir * (r_sk + clr - th)
                    ro.append(p_o)
                    ri.append(p_i)
                lo.append(ro)
                li.append(ri)

            def lame_mat(r, j):
                return 'bronze' if r == 2 else 'team'

            self.solid_grid(lo, li, lame_mat, lame_w, col_out=(0.95, 0.92, 0.90), col_in=(0.45, 0.40, 0.36))
            for ui in (1, 5, 9):
                nrm = (lo[2][ui] - li[2][ui]).normalized()
                self.rivet(lo[2][ui], nrm, lame_w, r=0.0045, h=0.0034, mat='iron', n=5)

        # --- B. Fitted Cross-Chest Leather Harness Strap (hugs torso/clavicle tightly, ZERO floating loop) ---
        # Parametric diagonal strap strictly evaluated on TORSO surface from right clavicle under galerus
        # across chest & back to left lower ribs (never raycasting onto the arm).
        n_str = 34
        # Strap path wraps around torso angle `ang` (0=+Y front, pi/2=+X right shoulder, pi=-Y back, 3pi/2=-X left flank)
        # Height z(ang) = 1.325 + 0.172 * sin(ang) -> peaks at z=1.497 right on the right shoulder clavicle (+X),
        # dips to z=1.153 on the left ribcage (-X).
        st_o, st_i = [], []
        w_offs = (-0.025, -0.011, 0.0, 0.011, 0.025)
        for wi, woff in enumerate(w_offs):
            ro, ri = [], []
            for k in range(n_str):
                ang = 2.0 * pi * k / n_str
                sa, ca = sin(ang), cos(ang)
                # Base height along diagonal band
                z_band = 1.328 + 0.168 * sa
                # Strap normal tilt in (x, z) plane so strap width stays uniform ~5cm
                z_pt = clamp(z_band + woff * 0.80, 1.09, 1.515)
                # Evaluate exact torso surface directly (never hits outstretched arm)
                p_skin = self.body.torso_point(z_pt, ang)
                # Slight pull-in right at right shoulder peak (sa > 0.75) so strap tucks cleanly UNDER the galerus.
                n_out = Vector((sa, ca, 0.25 * max(0.0, sa))).normalized()
                tuck = 0.004 * smooth(0.70, 0.95, sa)
                ex = (0.0105 if wi == 2 else (0.0088 if wi in (1, 3) else 0.0040)) - tuck
                ro.append(p_skin + n_out * max(0.002, ex))
                ri.append(p_skin - n_out * 0.002)
            st_o.append(ro)
            st_i.append(ri)

        strap_w = lambda p: self.body.torso_weight(p)
        self.solid_grid(st_o, st_i, 'leather', strap_w,
                        col_out=lambda r, j: (0.98, 0.88, 0.78) if r == 2 else (0.76, 0.68, 0.60),
                        col_in=(0.45, 0.40, 0.36), closed_u=True, include_inner=False)

        # Bronze studs along front & back of chest strap + heroic chest buckle over sternum.
        for idx_s in (3, 14, 19, 24, 31):
            pt = st_o[2][idx_s]
            nrm = (st_o[2][idx_s] - st_i[2][idx_s]).normalized()
            self.rivet(pt, nrm, strap_w, r=0.0056, h=0.0040, mat='bronze', n=5)
        p_cb = st_o[2][0]  # Front center sternum.
        n_cb = (st_o[2][0] - st_i[2][0]).normalized()
        t_cb = (st_o[2][1] - st_o[2][-1]).normalized()
        self.buckle_frame(p_cb + n_cb * 0.0025, n_cb, t_cb, strap_w, rx=0.017, rz=0.023, thick=0.0048, mat='bronze')

        # --- C. LEFT SHOULDER (-X): Graceful Draped `team` Cloth Shoulder Sash + Bronze Fibula Brooch ---
        # Smooth continuous arch over the deltoid & trapezius (ZERO pinch crease when arm lowers/swings)
        nu_m, nv_m = 13, 8
        raw_r = [[0.0] * nu_m for _ in range(nv_m)]
        for vi in range(nv_m):
            v = vi / (nv_m - 1)
            xa = 0.105 + 0.190 * v
            span = math.radians(68 + 26 * sin(pi * (v ** 0.85)))
            c = Vector((-xa, -0.046 - 0.016 * v, 1.448))
            for ui in range(nu_m):
                u = ui / (nu_m - 1)
                a = -span + 2.0 * span * u
                wdir = Vector((0.0, -sin(a), cos(a)))
                raw_r[vi][ui] = self.far(c, wdir, 0.22, 0.078)
        # Smooth radial profile along v so the cloth bridges smoothly across the armhole crease.
        for _ in range(4):
            nxt = [row[:] for row in raw_r]
            for vi in range(1, nv_m - 1):
                for ui in range(nu_m):
                    nxt[vi][ui] = max(raw_r[vi][ui], (raw_r[vi - 1][ui] + raw_r[vi][ui] + raw_r[vi + 1][ui]) / 3.0)
            raw_r = nxt

        m_o, m_i = [], []
        for vi in range(nv_m):
            v = vi / (nv_m - 1)
            xa = 0.105 + 0.190 * v
            span = math.radians(68 + 26 * sin(pi * (v ** 0.85)))
            c = Vector((-xa, -0.046 - 0.016 * v, 1.448))
            ro, ri = [], []
            for ui in range(nu_m):
                u = ui / (nu_m - 1)
                a = -span + 2.0 * span * u
                wdir = Vector((0.0, -sin(a), cos(a)))
                r_sk = raw_r[vi][ui]
                fold = 0.0055 * sin(u * pi * 5.0) * sin(pi * v)
                clr = 0.013 + 0.006 * sin(pi * v) + fold
                th = 0.0050 if (vi in (0, nv_m - 1) or ui in (0, nu_m - 1)) else 0.0038
                p_o = c + wdir * (r_sk + clr)
                p_i = c + wdir * (r_sk + clr - th)
                ro.append(p_o)
                ri.append(p_i)
            m_o.append(ro)
            m_i.append(ri)

        def mantle_w(p):
            # Cohesive clavicle_l -> upperarm_l blend (no spine_03 corner drag -> zero shoulder pinch)
            ax = abs(p.x)
            k_arm = 0.22 + 0.56 * smooth(0.115, 0.295, ax)
            return self._norm_w({'clavicle_l': 1.0 - k_arm, 'upperarm_l': k_arm})

        def mantle_col(r, j):
            u = j / (nu_m - 1)
            v = r / (nv_m - 1)
            crest = 0.5 + 0.5 * sin(u * pi * 5.0)
            sh = 0.72 + 0.28 * crest * (0.55 + 0.45 * sin(pi * v))
            return (sh, sh * 0.96, sh * 0.94)

        self.solid_grid([list(reversed(r)) for r in m_o], [list(reversed(r)) for r in m_i],
                        'team', mantle_w, col_out=lambda r, j: mantle_col(r, nu_m - 1 - j),
                        col_in=(0.55, 0.50, 0.48))

        p_fib = m_o[1][3]
        n_fib = (m_o[1][3] - m_i[1][3]).normalized()
        self.rivet(p_fib, n_fib, mantle_w, r=0.016, h=0.0085, mat='bronze', n=10, col=(1.0, 0.96, 0.88))
        self.rivet(p_fib + n_fib * 0.006, n_fib, mantle_w, r=0.006, h=0.004, mat='iron', n=5)

    # ------------------------------------------------------------ 6. Wrapped Forearm (Manica) & Left Arm Wrapping

    def build_arm_wraps(self):
        """Right arm (+X): quilted linen elbow/forearm wrap (`cloth`) + overlapping beveled
        `bronze`/`leather` laminated `manica` scales with iron rivets + wrist guard cuff.
        Left arm (-X): spiraled linen forearm wrapping (`cloth`) + beveled leather wrist bracer with studs."""

        # --- A. RIGHT ARM (+X): Layered Manica + Quilted Linen Elbow Under-Wrap ---
        rw = lambda p: self.body.arm_weight(1, p)

        def arm_ring(x_abs, off, side=1, n=14, ridge_fn=None):
            c = Vector((side * x_abs, -0.070, 1.454))
            ways = [Vector((0.0, cos(2 * pi * k / n), sin(2 * pi * k / n))) for k in range(n)]
            rs = self.even([min(0.088, self.far(c, w, 0.12, 0.044)) for w in ways], times=3, closed=True)
            pts = []
            for k, (w, r_sk) in enumerate(zip(ways, rs)):
                extra = ridge_fn(k, n) if ridge_fn else 0.0
                pts.append(c + w * (r_sk + off + extra))
            return pts, ways

        # 1. Quilted linen under-sleeve (`cloth`) visible at elbow crease & wrist edge (x = 0.435..0.695)
        n_w = 12
        linen_xs = [0.432, 0.455, 0.478, 0.506, 0.548, 0.592, 0.636, 0.688]
        l_out, l_in = [], []
        for idx_x, xa in enumerate(linen_xs):
            po, _ = arm_ring(xa, 0.0075, side=1, n=n_w,
                             ridge_fn=lambda k, n, ix=idx_x: 0.0022 * sin(ix * 2.4 + 2 * pi * k / n))
            pi_r, _ = arm_ring(xa, 0.0015, side=1, n=n_w)
            l_out.append(po)
            l_in.append(pi_r)
        self.solid_grid(l_out, l_in, 'cloth', rw,
                        col_out=lambda r, j: (0.86, 0.80, 0.72) if r % 2 == 0 else (0.72, 0.66, 0.58),
                        col_in=(0.50, 0.45, 0.40), closed_u=True, include_inner=False)

        # 2. Overlapping Solid Laminated Manica Bands (starts cleanly under 2nd deltoid lame at x=0.352)
        lames = [
            (0.352, 0.402, 'leather'),
            (0.398, 0.448, 'bronze'),
            (0.478, 0.524, 'bronze'),
            (0.520, 0.566, 'leather'),
            (0.562, 0.608, 'bronze'),
            (0.604, 0.650, 'leather'),
            (0.646, 0.688, 'bronze'),
        ]
        for li_idx, (x0, x1, mat) in enumerate(lames):
            is_cuff = (li_idx == len(lames) - 1)
            p0_o, ways = arm_ring(x0, 0.0125, side=1, n=n_w)
            pm_o, _    = arm_ring(0.5 * (x0 + x1), 0.0170, side=1, n=n_w)
            p1_o, _    = arm_ring(x1 + 0.004, 0.0160 if is_cuff else 0.0195, side=1, n=n_w)
            p0_i, _    = arm_ring(x0, 0.0085, side=1, n=n_w)
            pm_i, _    = arm_ring(0.5 * (x0 + x1), 0.0120, side=1, n=n_w)
            # Tuck final wrist cuff rim neatly down onto the linen under-wrap so there's zero dark gap.
            p1_i, _    = arm_ring(x1 + 0.004, 0.0065 if is_cuff else 0.0135, side=1, n=n_w)
            c_out = (0.98, 0.94, 0.88) if mat == 'bronze' else (0.94, 0.84, 0.74)
            self.solid_grid([p0_o, pm_o, p1_o], [p0_i, pm_i, p1_i], mat, rw,
                            col_out=lambda r, j, co=c_out: co if r == 2 else tuple(x * 0.82 for x in co),
                            col_in=(0.45, 0.40, 0.35), closed_u=True, include_inner=False)
            if mat == 'bronze':
                for rk in (3, 9):
                    self.rivet(pm_o[rk], ways[rk], rw, r=0.0042, h=0.0032, mat='iron', n=5)

        # --- B. LEFT FOREARM (-X): Spiraled Linen Wrapping (`cloth`) + Beveled Leather Wrist Bracer ---
        lw = lambda p: self.body.arm_weight(-1, p)
        wrap_xs = [0.515, 0.544, 0.573, 0.602, 0.631, 0.660, 0.690]
        wo, wi = [], []
        for idx_x, xa in enumerate(wrap_xs):
            po, _ = arm_ring(xa, 0.0072, side=-1, n=n_w,
                             ridge_fn=lambda k, n, ix=idx_x: 0.0028 * sin(ix * 2.6 - 2 * pi * k / n))
            pi_r, _ = arm_ring(xa, 0.0010, side=-1, n=n_w)
            wo.append(list(reversed(po)))
            wi.append(list(reversed(pi_r)))
        self.solid_grid(wo, wi, 'cloth', lw,
                        col_out=lambda r, j: (0.90, 0.84, 0.76) if r % 2 == 0 else (0.74, 0.68, 0.60),
                        col_in=(0.50, 0.45, 0.40), closed_u=True, include_inner=False)

        br_xs = [(0.568, 0.010), (0.576, 0.0155), (0.620, 0.0160), (0.664, 0.0155), (0.672, 0.010)]
        bo, bi = [], []
        ways_l = None
        for xa, off in br_xs:
            po, ways_l = arm_ring(xa, off, side=-1, n=n_w)
            pi_r, _ = arm_ring(xa, off - 0.0055, side=-1, n=n_w)
            bo.append(list(reversed(po)))
            bi.append(list(reversed(pi_r)))
        self.solid_grid(bo, bi, lambda r, j: 'bronze' if r in (0, 3) else 'leather', lw,
                        col_out=lambda r, j: (0.96, 0.90, 0.84) if r in (1, 2) else (0.86, 0.80, 0.72),
                        col_in=(0.45, 0.40, 0.35), closed_u=True, include_inner=False)
        for rk in (2, 4, 6):
            idx_rev = n_w - 1 - rk
            self.rivet(bo[2][idx_rev], ways_l[rk], lw, r=0.0044, h=0.0034, mat='iron', n=5)

    # ------------------------------------------------------------ 7. Folded Headband (`team`) with Knot & Tails

    def build_headband(self):
        """Folded `team` cloth headband hugging the forehead & temples (cleanly inside helmet clearance.)
        with a sculpted 3D knot at the nape and two pleated flowing cloth tails behind."""
        HEAD = {'Head': 1.0}
        c0 = Vector((0.0, 0.002, 1.700))
        N = 28

        def crown_ring(z_off, rad_off, tilt=0.08):
            pts = []
            ways = []
            for i in range(N):
                a = 2.0 * pi * i / N
                w = Vector((sin(a), cos(a), 0.0))
                c = c0 + Vector((0.0, 0.0, z_off + tilt * w.y * 0.1))
                ways.append((c, w))
            rs = self.even([self.far(c, w, 0.16, 0.080) for c, w in ways], times=3, closed=True)
            for (c, w), r_sk in zip(ways, rs):
                # Subtle twisted cloth fold wave around the band
                p = c + w * (r_sk + rad_off)
                pts.append(p)
            return pts

        # Solid folded cloth band (z = 1.740..1.774 — sits cleanly above the furrowed brow ridge)
        hb_spec = [
            (0.040, 0.003, -0.002),
            (0.045, 0.011,  0.001),
            (0.056, 0.012,  0.001),
            (0.067, 0.011,  0.001),
            (0.074, 0.003, -0.002),
        ]
        ho = [crown_ring(z, oo) for z, oo, _ in hb_spec]
        hi = [crown_ring(z, oi) for z, _, oi in hb_spec]
        self.solid_grid(ho, hi, 'team', HEAD,
                        col_out=lambda r, j: (0.98, 0.96, 0.94) if r in (1, 3) else (0.76, 0.72, 0.70),
                        col_in=(0.55, 0.50, 0.48), closed_u=True, include_inner=False)

        # Sculpted 3D cloth knot at the back of the head (i = N//2, -Y)
        knot_c = ho[2][N // 2] + Vector((0.0, -0.008, 0.0))
        self.rivet(knot_c, Vector((0, -1, -0.15)), HEAD, r=0.019, h=0.014, mat='team', n=8, col=(0.90, 0.88, 0.86))

        # Two solid, softly fluttering pleated `team` cloth tails hanging from the knot.
        for s in (-1, 1):
            to, ti = [], []
            for vi, v in enumerate((0.0, 0.25, 0.52, 0.78, 1.0)):
                ro, ri = [], []
                for wi, w_u in enumerate((-1.0, 0.0, 1.0)):
                    # Graceful sweeping arc behind neck
                    width = 0.013 + 0.012 * v
                    px = knot_c.x + s * (0.010 + 0.038 * v) + w_u * width
                    py = knot_c.y - 0.006 - 0.068 * (v ** 0.75) + 0.006 * sin(v * pi * 2.0) * s
                    pz = knot_c.z + 0.004 - 0.125 * (v ** 1.35)
                    # Subtle longitudinal cloth crease along tail center
                    py -= 0.0035 if wi == 1 else 0.0
                    p_o = Vector((px, py, pz))
                    p_i = Vector((px, py + 0.0045, pz))
                    ro.append(p_o)
                    ri.append(p_i)
                to.append(ro)
                ti.append(ri)
            self.solid_grid(to, ti, 'team', HEAD,
                            col_out=lambda r, j: (0.96, 0.94, 0.92) if j == 1 else (0.78, 0.74, 0.72),
                            col_in=(0.62, 0.58, 0.56))

    # ------------------------------------------------------------ Build All Gear

    def build_all(self):
        self.build_sandals()
        self.build_greaves()
        self.build_skirt()
        self.build_belt()
        self.build_shoulders_and_harness()
        self.build_arm_wraps()
        self.build_headband()

    def to_blender_object(self, rig, materials_fn):
        me = bpy.data.meshes.new('gear')
        ob = bpy.data.objects.new('gear', me)
        bpy.context.scene.collection.objects.link(ob)

        used_mats = []
        for _, m, _ in self.faces:
            if m not in used_mats:
                used_mats.append(m)
        for m in used_mats:
            me.materials.append(materials_fn(m))

        bm = bmesh.new()
        col_layer = bm.loops.layers.float_color.new('Color')
        vs = [bm.verts.new(p) for p in self.verts]
        bm.verts.ensure_lookup_table()

        seen = set()
        for idx, m, sm in self.faces:
            key = frozenset(idx)
            if key in seen:
                continue
            seen.add(key)
            try:
                face = bm.faces.new([vs[i] for i in idx])
            except ValueError:
                continue
            face.material_index = used_mats.index(m)
            face.smooth = sm
            for loop, vi in zip(face.loops, idx):
                c = self.vcol[vi]
                loop[col_layer] = (c[0], c[1], c[2], 1.0)

        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3], quad_method='BEAUTY')
        bm.to_mesh(me)
        bm.free()

        me.color_attributes.active_color = me.color_attributes['Color']
        me.color_attributes.render_color_index = 0
        me.set_sharp_from_angle(angle=math.radians(42))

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
