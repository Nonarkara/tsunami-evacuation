"""Nonlinear shallow-water solver on a longitude/latitude grid, with a moving shoreline.

Staggered grid, momentum-conserving upwind advection, semi-implicit Manning friction
(Stelling and Duinmeijer 2003). Mass is conserved to rounding: every flux leaves one
cell and enters its neighbour. Row 0 is the south edge.
"""
import math
import numpy as np
from numba import njit, prange

G, R, DRY = 9.81, 6371000.0, 0.01


@njit(parallel=True, fastmath=True, cache=True)
def step(eta, zb, u, v, qx, qy, dx, dy, cosf, dt, manning, floor):
    """One step. u[j,i] sits between cells i-1 and i; v[j,i] between rows j-1 and j."""
    nj, ni = eta.shape
    # Momentum. Reads old u and v through qx, qy; writes un, vn.
    un, vn = u.copy(), v.copy()
    for j in prange(nj):
        for i in range(1, ni):
            zf = max(zb[j, i - 1], zb[j, i])
            hf = max(eta[j, i - 1], eta[j, i]) - zf
            if hf <= DRY:
                un[j, i] = 0.0
                continue
            a = 0.0
            hb = 0.5 * (max(eta[j, i - 1] - zb[j, i - 1], 0.0) + max(eta[j, i] - zb[j, i], 0.0))
            if hb > DRY and hb < 500.0 and 1 < i < ni - 1:
                ql, qr = 0.5 * (qx[j, i - 1] + qx[j, i]), 0.5 * (qx[j, i] + qx[j, i + 1])
                ul = u[j, i - 1] if ql > 0 else u[j, i]
                ur = u[j, i] if qr > 0 else u[j, i + 1]
                a += (qr * ur - ql * ul - u[j, i] * (qr - ql)) / (hb * dx[j])
                if 0 < j < nj - 1:
                    qs, qn = 0.5 * (qy[j, i - 1] + qy[j, i]), 0.5 * (qy[j + 1, i - 1] + qy[j + 1, i])
                    us = u[j - 1, i] if qs > 0 else u[j, i]
                    uu = u[j, i] if qn > 0 else u[j + 1, i]
                    a += (qn * uu - qs * us - u[j, i] * (qn - qs)) / (hb * dy)
            vv = 0.25 * (v[j, i - 1] + v[j, i] + v[j + 1, i - 1] + v[j + 1, i])
            speed = math.sqrt(u[j, i] ** 2 + vv ** 2)
            fr = G * manning[j, i] ** 2 * speed / max(hf, 0.05) ** (4 / 3)
            un[j, i] = (u[j, i] - dt * (G * (eta[j, i] - eta[j, i - 1]) / dx[j] + a)) / (1 + dt * fr)
    for j in prange(1, nj):
        for i in range(ni):
            zf = max(zb[j - 1, i], zb[j, i])
            hf = max(eta[j - 1, i], eta[j, i]) - zf
            if hf <= DRY:
                vn[j, i] = 0.0
                continue
            a = 0.0
            hb = 0.5 * (max(eta[j - 1, i] - zb[j - 1, i], 0.0) + max(eta[j, i] - zb[j, i], 0.0))
            if hb > DRY and hb < 500.0 and 1 < j < nj - 1:
                qs, qn = 0.5 * (qy[j - 1, i] + qy[j, i]), 0.5 * (qy[j, i] + qy[j + 1, i])
                vs = v[j - 1, i] if qs > 0 else v[j, i]
                vu = v[j, i] if qn > 0 else v[j + 1, i]
                a += (qn * vu - qs * vs - v[j, i] * (qn - qs)) / (hb * dy)
                if 0 < i < ni - 1:
                    ql, qr = 0.5 * (qx[j - 1, i] + qx[j, i]), 0.5 * (qx[j - 1, i + 1] + qx[j, i + 1])
                    vl = v[j, i - 1] if ql > 0 else v[j, i]
                    vr = v[j, i] if qr > 0 else v[j, i + 1]
                    a += (qr * vr - ql * vl - v[j, i] * (qr - ql)) / (hb * dx[j])
            uu = 0.25 * (u[j - 1, i] + u[j, i] + u[j - 1, i + 1] + u[j, i + 1])
            speed = math.sqrt(v[j, i] ** 2 + uu ** 2)
            fr = G * manning[j, i] ** 2 * speed / max(hf, 0.05) ** (4 / 3)
            vn[j, i] = (v[j, i] - dt * (G * (eta[j, i] - eta[j - 1, i]) / dy + a)) / (1 + dt * fr)
    # Fluxes with the upstream depth; centred in deep water, where upwinding would damp the wave.
    for j in prange(nj):
        for i in range(1, ni):
            w = un[j, i]
            if w == 0.0:
                qx[j, i] = 0.0
                continue
            zf = max(zb[j, i - 1], zb[j, i])
            if zf < floor:
                h = 0.5 * (eta[j, i - 1] - zb[j, i - 1] + eta[j, i] - zb[j, i])
            else:
                h = max((eta[j, i - 1] if w > 0 else eta[j, i]) - zf, 0.0)
            # Froude limit 2: a safety net at the wetting front, not a tuning knob.
            lim = 2.0 * math.sqrt(G * max(h, DRY))
            w = min(max(w, -lim), lim)
            un[j, i] = w
            qx[j, i] = w * h
    for j in prange(1, nj):
        for i in range(ni):
            w = vn[j, i]
            if w == 0.0:
                qy[j, i] = 0.0
                continue
            zf = max(zb[j - 1, i], zb[j, i])
            if zf < floor:
                h = 0.5 * (eta[j - 1, i] - zb[j - 1, i] + eta[j, i] - zb[j, i])
            else:
                h = max((eta[j - 1, i] if w > 0 else eta[j, i]) - zf, 0.0)
            lim = 2.0 * math.sqrt(G * max(h, DRY))
            w = min(max(w, -lim), lim)
            vn[j, i] = w
            qy[j, i] = w * h
    return un, vn


@njit(parallel=True, fastmath=True, cache=True)
def limit(eta, zb, qx, qy, dx, dy, cosf, coscell, dt, scale):
    """A cell can never give away more water than it holds."""
    nj, ni = eta.shape
    for j in prange(nj):
        for i in range(ni):
            out = (max(qx[j, i + 1], 0) + max(-qx[j, i], 0)) / dx[j] + \
                  (max(qy[j + 1, i], 0) * cosf[j + 1] + max(-qy[j, i], 0) * cosf[j]) / (dy * coscell[j])
            have = max(eta[j, i] - zb[j, i], 0.0)
            scale[j, i] = min(1.0, have / (dt * out)) if out * dt > have else 1.0
    for j in prange(nj):
        for i in range(1, ni):
            qx[j, i] *= scale[j, i - 1] if qx[j, i] > 0 else scale[j, i]
    for j in prange(1, nj):
        for i in range(ni):
            qy[j, i] *= scale[j - 1, i] if qy[j, i] > 0 else scale[j, i]
    for j in prange(nj):
        for i in range(ni):
            eta[j, i] -= dt * ((qx[j, i + 1] - qx[j, i]) / dx[j]
                               + (qy[j + 1, i] * cosf[j + 1] - qy[j, i] * cosf[j]) / (dy * coscell[j]))


class Grid:
    def __init__(self, west, south, step_deg, zb, manning=0.025):
        self.west, self.south, self.d = west, south, step_deg
        self.zb = zb.astype(np.float64)
        nj, ni = zb.shape
        self.lat = south + (np.arange(nj) + .5) * step_deg
        self.lon = west + (np.arange(ni) + .5) * step_deg
        self.dy = math.radians(step_deg) * R
        self.coscell = np.cos(np.radians(self.lat))
        self.cosf = np.cos(np.radians(south + np.arange(nj + 1) * step_deg))
        self.dx = self.dy * self.coscell
        self.eta = np.maximum(self.zb, 0.0)
        self.u, self.v = np.zeros((nj, ni + 1)), np.zeros((nj + 1, ni))
        self.qx, self.qy, self.scale = self.u.copy(), self.v.copy(), np.ones((nj, ni))
        self.manning = np.broadcast_to(np.asarray(manning, float), (nj, ni)).copy()
        deepest = max(-self.zb.min(), 1.0) + 5
        self.dtmax = 0.7 / math.sqrt(G * deepest * (1 / self.dx.min() ** 2 + 1 / self.dy ** 2))

    def advance(self, dt, boundary):
        """boundary(self): sets the edge velocities before the mass update."""
        self.u, self.v = step(self.eta, self.zb, self.u, self.v, self.qx, self.qy, self.dx, self.dy,
                              self.cosf, dt, self.manning, -50.0)
        boundary(self)
        for edge, q, vel in ((0, self.qx, self.u), (-1, self.qx, self.u)):
            q[:, edge] = vel[:, edge] * np.maximum(self.eta[:, edge] - self.zb[:, edge], 0)
        for edge in (0, -1):
            self.qy[edge] = self.v[edge] * np.maximum(self.eta[edge] - self.zb[edge], 0)
        limit(self.eta, self.zb, self.qx, self.qy, self.dx, self.dy, self.cosf, self.coscell, dt, self.scale)

    def depth(self):
        return np.maximum(self.eta - self.zb, 0)


def radiate(g, parent=None):
    """Flather condition: outgoing waves leave; the parent grid's wave comes in."""
    sides = {'w': (g.eta[:, 0], g.zb[:, 0], -1), 'e': (g.eta[:, -1], g.zb[:, -1], 1),
             's': (g.eta[0], g.zb[0], -1), 'n': (g.eta[-1], g.zb[-1], 1)}
    for k, (eta, zb, sign) in sides.items():
        h = np.maximum(eta - zb, 0)
        pe, pu = parent[k] if parent else (np.zeros_like(eta), np.zeros_like(eta))
        wet = h > 0.5
        vel = np.where(wet, pu + sign * np.sqrt(G / np.maximum(h, .5)) * (eta - pe), 0.0)
        if k == 'w': g.u[:, 0] = vel
        elif k == 'e': g.u[:, -1] = vel
        elif k == 's': g.v[0] = vel
        else: g.v[-1] = vel


def sampler(parent, lon, lat):
    """Bilinear weights from a parent's cell centres; wet neighbours only."""
    x = np.clip((lon - parent.west) / parent.d - .5, 0, parent.zb.shape[1] - 1.001)
    y = np.clip((lat - parent.south) / parent.d - .5, 0, parent.zb.shape[0] - 1.001)
    i, j = x.astype(int), y.astype(int)
    fx, fy = x - i, y - j
    idx = [(j, i), (j, i + 1), (j + 1, i), (j + 1, i + 1)]
    w = np.stack([(1 - fx) * (1 - fy), fx * (1 - fy), (1 - fx) * fy, fx * fy])
    wet = np.stack([parent.zb[a] < -0.5 for a in idx])
    w = w * wet
    total = w.sum(0)
    w = np.where(total > 0, w / np.maximum(total, 1e-9), 0)
    return lambda f: sum(w[k] * f[idx[k]] for k in range(4))


class Nest:
    """A child grid driven at its edges by its parent."""
    def __init__(self, parent, child):
        self.p, self.c = parent, child
        nj, ni = child.zb.shape
        e = child.west + ni * child.d
        n = child.south + nj * child.d
        pts = {'w': (np.full(nj, child.west), child.lat), 'e': (np.full(nj, e), child.lat),
               's': (child.lon, np.full(ni, child.south)), 'n': (child.lon, np.full(ni, n))}
        self.s = {k: sampler(parent, *p) for k, p in pts.items()}
        self.now = self.read()

    def read(self):
        pu = .5 * (self.p.u[:, 1:] + self.p.u[:, :-1])
        pv = .5 * (self.p.v[1:] + self.p.v[:-1])
        eta = np.where(self.p.zb < 0, self.p.eta, 0)
        return {k: (f(eta), f(pu if k in 'we' else pv)) for k, f in self.s.items()}

    def advance(self, dt_parent, children=()):
        nxt = self.read()
        n = max(1, math.ceil(dt_parent / self.c.dtmax))
        for m in range(n):
            t = (m + 1) / n
            mix = {k: tuple((1 - t) * a + t * b for a, b in zip(self.now[k], nxt[k])) for k in nxt}
            self.c.advance(dt_parent / n, lambda g: radiate(g, mix))
            for kid in children:
                kid[0].advance(dt_parent / n, kid[1])
        self.now = nxt


if __name__ == '__main__':
    # Still water over rough ground stays still; a closed basin keeps its water; a wave travels at sqrt(gh).
    rng = np.random.default_rng(1)
    g = Grid(98, 8, 1 / 1200, rng.uniform(-20, 5, (60, 60)))
    wall = lambda g: None
    for _ in range(200): g.advance(g.dtmax, wall)
    assert np.abs(g.eta - np.maximum(g.zb, 0)).max() < 1e-9, 'lake at rest moved'
    g.eta[20:30, 20:30] += 3 * (g.zb[20:30, 20:30] < 0)
    area = g.dx[:, None] * g.dy
    before = (g.depth() * area).sum()
    for _ in range(1500): g.advance(g.dtmax / 2, wall)
    after = (g.depth() * area).sum()
    assert abs(after / before - 1) < 1e-9, f'water not conserved: {after / before - 1}'
    assert (g.eta >= g.zb - 1e-9).all() and np.isfinite(g.eta).all()
    g = Grid(90, 0, 1 / 60, np.full((8, 600), -4000.0))
    x = np.arange(600)
    g.eta += np.exp(-((x - 100) / 12) ** 2)
    t = 0
    while t < 2400: g.advance(g.dtmax, wall); t += g.dtmax
    got = (250 + g.eta[4, 250:].argmax() - 100) * g.dx[4] / t
    print('speed', round(got, 1), 'theory', round(math.sqrt(G * 4000), 1), 'height', round(g.eta[4, 250:].max(), 3))
    assert abs(got / math.sqrt(G * 4000) - 1) < .01 and g.eta[4, 250:].max() > .47
    # Ritter dam break onto a dry bed: the front should run ahead and never pass 2*sqrt(gh).
    g = Grid(98, 0, 1 / 11132, np.zeros((4, 800)), manning=0)
    g.eta[:, :400] = 5
    t = 0
    while t < 20: g.advance(.1, wall); t += .1
    h = g.eta[2]
    exact = np.clip((2 * math.sqrt(G * 5) - (np.arange(800) - 399.5) * g.dx[2] / t) / 3, 0, math.sqrt(G * 5)) ** 2 / G
    err = np.abs(h - exact).mean() / 5
    print('dam-break mean error', round(err, 4))
    assert err < .02
    print('ok')
