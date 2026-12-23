/**
 * P6b-1 (D55): the Python text python.ts puts in a figure's script beside its own statements: the helpers a series
 * kind or an axis needs (only those the figure uses), the legend's placement and the `INL_PY_CHECK=1` branch the
 * harness reads (scripts/harness/inl/check-py.mjs). Kept apart so python.ts stays the writer's logic.
 */

/** Draws a code × row map (`PyMesh`) with its colour bar. */
export const MESH_HELPER = `
def mesh(ax, codes, rows, colours, bounds, label, ticks, gid):
    """The code x row map: each row's value per code as a cell code +- 0.5, row 0 at the top, and its colour bar."""
    codes = np.asarray(codes, dtype=float)
    lo = codes - 0.5
    edges = np.unique(np.concatenate([lo, codes + 0.5]))
    z = np.full((len(rows), len(edges) - 1), np.nan)
    z[:, np.searchsorted(edges, lo)] = np.asarray(rows, dtype=float)
    norm = matplotlib.colors.BoundaryNorm(bounds, len(colours))
    m = ax.pcolormesh(edges, np.arange(len(rows) + 1), np.ma.masked_invalid(z[::-1]), cmap=matplotlib.colors.ListedColormap(colours), norm=norm, gid=gid)
    bar = fig.colorbar(m, ax=ax, ticks=ticks, format="%.2g", label=label, fraction=0.05, pad=0.01)
    fig.canvas.draw()
    if bar.ax.yaxis.label.get_window_extent().height > bar.ax.bbox.height:
        bar.set_label("")
    # E4c: a bar too short for its two end labels centred on their ends has them outside its ends instead.
    marks = bar.ax.yaxis.get_ticklabels()
    if len(marks) == 2 and bar.ax.bbox.height < 2.6 * max(t.get_window_extent().height for t in marks):
        marks[0].set_va("top")
        marks[1].set_va("bottom")
    return m
`;

/** Ticks and labels of a time axis in ms: clock times or seconds. */
export const TIME_HELPER = `
class Clock(ticker.Locator):
    """Ticks of a clock axis in ms at whole seconds, minutes or hours, at most five."""
    STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 21600, 43200, 86400]
    step = 1000.0

    def __call__(self):
        return self.tick_values(*self.axis.get_view_interval())

    def tick_values(self, vmin, vmax):
        a, b = sorted((vmin, vmax))
        Clock.step = next((s * 1000.0 for s in self.STEPS if (b - a) / (s * 1000.0) <= 5), 86400e3)
        return np.arange(np.ceil(a / Clock.step) * Clock.step, b + 1e-6, Clock.step)


def clock(utc):
    """Tick labels of ms since 1970 as times of day (UTC, or this computer's time zone)."""
    import datetime as dt
    zone = dt.timezone.utc if utc else None
    return ticker.FuncFormatter(lambda v, _: dt.datetime.fromtimestamp(v / 1000.0, zone).strftime("%H:%M:%S" if Clock.step < 60000 else "%H:%M"))


def seconds():
    """Tick labels of ms as seconds."""
    return ticker.FuncFormatter(lambda v, _: f"{v / 1000.0:g}")
`;

/**
 * The legend's place: where the chart has it (or matplotlib's emptiest corner) when it covers no data point or line
 * (lines sampled every 3 px, bars as their boxes, within 1 px); else above the top panel in as many columns as fit
 * the figure's width. The figure keeps its size: the panels give the room.
 */
export const LEGEND_HELPER = `
def points_of(a, dense):
    """An artist's data points and line vertices drawn inside its panel in display px (lines sampled every 3 px when dense), and its bars' boxes."""
    b = a.axes.bbox
    if isinstance(a, matplotlib.patches.Rectangle):
        e = a.get_window_extent()
        x0, x1, y0, y1 = max(e.x0, b.x0), min(e.x1, b.x1), max(e.y0, b.y0), min(e.y1, b.y1)
        return np.zeros((0, 2)), [(x0, y0, x1, y1)] if x1 > x0 and y1 > y0 else []
    if isinstance(a, matplotlib.lines.Line2D):
        parts = [np.column_stack([np.asarray(a.get_xdata(), dtype=float), np.asarray(a.get_ydata(), dtype=float)])]
        joined = a.get_linestyle() not in ("None", "none", "", " ")
    elif isinstance(a, matplotlib.collections.LineCollection):
        parts, joined = [np.asarray(s, dtype=float) for s in a.get_segments()], True
    elif isinstance(a, matplotlib.collections.Collection):
        parts, joined = [p.vertices for p in a.get_paths()], False
    elif isinstance(a, matplotlib.patches.Patch):
        parts, joined = [a.get_path().vertices], False
    else:
        return np.zeros((0, 2)), []
    tr = a.get_transform()
    pts = [np.zeros((0, 2))]
    for xy in parts:
        if not len(xy):
            continue
        xy = tr.transform(xy)
        if dense and joined and len(xy) > 1:
            p, q = xy[:-1], xy[1:]
            ok = np.isfinite(p).all(axis=1) & np.isfinite(q).all(axis=1)
            p, q = p[ok], q[ok]
            n = np.maximum(1, np.ceil(np.hypot(*(q - p).T) / 3)).astype(int)
            at = np.repeat(np.arange(len(p)), n)
            f = (np.arange(n.sum()) - np.repeat(np.cumsum(n) - n, n)) / np.repeat(n, n)
            xy = np.vstack([xy, p[at] + (q - p)[at] * f[:, None]])
        xy = xy[np.isfinite(xy).all(axis=1)]
        pts.append(xy[(xy[:, 0] >= b.x0 - 0.5) & (xy[:, 0] <= b.x1 + 0.5) & (xy[:, 1] >= b.y0 - 0.5) & (xy[:, 1] <= b.y1 + 0.5)])
    return np.vstack(pts), []


def drawn_points(dense, guides=False):
    """Every data artist's points drawn inside its panel, and the bars' boxes (guides: the guide lines' too)."""
    pts, boxes = [np.zeros((0, 2))], []
    for a in fig.findobj(lambda a: a.axes in PANELS and (a.get_gid() in DATA or guides and a.get_gid() in GUIDES)):
        p, b = points_of(a, dense)
        pts.append(p)
        boxes += b
    return np.vstack(pts), boxes


def note_box(a):
    """A note's text with its frame as drawn (clipped to its panel), in display px; None when nothing of it shows."""
    from matplotlib.transforms import Bbox
    e = a.get_window_extent()
    if a.get_bbox_patch() is not None:
        e = Bbox.union([e, a.get_bbox_patch().get_window_extent()])
    if a.get_clip_on() and a.axes is not None:
        e = Bbox.intersection(e, a.axes.bbox)
    return e


def text_boxes():
    """E4d: the boxes of the panels' texts in display px: tick labels in view, axis labels, titles, the chart's own
    texts and the notes (as drawn, clipped to their panel), and the figure's title."""
    out = []
    for ax in PANELS:
        b = ax.bbox
        ticks = [t for t in ax.get_xticklabels() if b.x0 - 1 <= t.get_window_extent().x0 / 2 + t.get_window_extent().x1 / 2 <= b.x1 + 1]
        ticks += [t for t in ax.get_yticklabels() if b.y0 - 1 <= t.get_window_extent().y0 / 2 + t.get_window_extent().y1 / 2 <= b.y1 + 1]
        for t in list(ax.texts) + ticks + [ax.xaxis.label, ax.yaxis.label, ax.title]:
            if t.get_visible() and t.get_text().strip():
                e = note_box(t)
                if e is not None and e.width > 0 and e.height > 0:
                    out.append((e.x0, e.y0, e.x1, e.y1))
    if fig._suptitle is not None and fig._suptitle.get_text():
        e = fig._suptitle.get_window_extent()
        out.append((e.x0, e.y0, e.x1, e.y1))
    return out


def covers(e, pad=1.0, texts=False, legends=False, guides=False):
    """Whether the box e (display px) covers a data point, a line, a bar or a note (E4d: with texts, any text of
    text_boxes too; K18c: with legends, a legend placed; K28: with guides, a guide line)."""
    pts, boxes = drawn_points(True, guides)
    if legends:
        for leg in [a.get_legend() for a in PANELS] + list(fig.legends):
            if leg is not None:
                b = leg.get_window_extent()
                boxes.append((b.x0, b.y0, b.x1, b.y1))
    for a in fig.findobj(lambda a: isinstance(a, matplotlib.text.Text) and str(a.get_gid()).startswith("n")):
        b = note_box(a)
        if b is not None:
            boxes.append((b.x0, b.y0, b.x1, b.y1))
    if texts:
        boxes += text_boxes()
    x0, y0, x1, y1 = e.x0 - pad, e.y0 - pad, e.x1 + pad, e.y1 + pad
    if ((pts[:, 0] > x0) & (pts[:, 0] < x1) & (pts[:, 1] > y0) & (pts[:, 1] < y1)).any():
        return True
    return any(b[0] < x1 and b[2] > x0 and b[1] < y1 and b[3] > y0 for b in boxes)


def fit_labels(min_size):
    """The y labels of the panels stacked in each column (fitText.ts' fitStack): a panel without a label lends its
    height to the labelled one above it (the top ones to the first below), and each label, centred on its panel, stays
    in that room: one line, else two broken at the space nearest the middle, else shrunk to at least min_size, else
    shrunk until it fits. Two labels never touch. K18c: run again once the legend is placed (a legend above or beside
    the panels makes them smaller)."""
    fig.canvas.draw()
    r = fig.canvas.get_renderer()
    NL = chr(10)
    cols = {}
    for ax in PANELS:
        cols.setdefault(round(ax.get_position().x0, 3), []).append(ax)
    for col in cols.values():
        col.sort(key=lambda q: -q.get_position().y1)
        boxes = [q.get_window_extent(r) for q in col]
        texts = [q.yaxis.label.get_text() for q in col]
        owner, last = [], -1
        for i, t in enumerate(texts):
            last = i if t else last
            owner.append(last)
        first = next((i for i, t in enumerate(texts) if t), -1)
        owner = [first if o < 0 else o for o in owner]
        for i, q in enumerate(col):
            if not texts[i]:
                continue
            mine = [boxes[j] for j in range(len(col)) if owner[j] == i]
            c = (boxes[i].y0 + boxes[i].y1) / 2
            room = 2 * min(max(e.y1 for e in mine) - c, c - min(e.y0 for e in mine))
            lab = q.yaxis.label
            # K18c: run again once the legend is placed, from the label as the chart gave it.
            if not hasattr(lab, "inl_first"):
                lab.inl_first = (lab.get_text(), lab.get_fontsize())
            t, size = lab.inl_first

            def long(text):
                lab.set_text(text)
                lab.set_fontsize(size)
                return max(1e-9, lab.get_window_extent(r).height)

            cut = min((k for k, ch in enumerate(t) if ch == " "), key=lambda k: abs(k - len(t) / 2), default=-1)
            forms = [t] + ([t[:cut] + NL + t[cut + 1:]] if cut >= 0 and NL not in t else [])
            lengths = [long(f) for f in forms]
            pick = next(((f, size) for f, n in zip(forms, lengths) if n <= room), None)
            if pick is None:
                pick = next(((f, size * room / n) for f, n in zip(forms, lengths) if size * room / n >= min_size), None)
            if pick is None:
                pick = (forms[-1], size * room / lengths[-1])
            lab.set_text(pick[0])
            lab.set_fontsize(pick[1])


def fit_note(t, alts):
    """A text running out of its panel goes to the other side of its point, else a shorter form of it does
    (fitText.ts' fitSide); when none fits, the shortest on the side it runs out less."""
    fig.canvas.draw()
    r = fig.canvas.get_renderer()
    box = t.axes.get_window_extent(r)
    ha, dx = t.get_ha(), t.xyann

    def put(text, flip):
        t.set_text(text)
        t.set_ha({"left": "right", "right": "left"}.get(ha, ha) if flip else ha)
        if t.anncoords == "offset points":
            t.xyann = (-dx[0] if flip else dx[0], dx[1])
        e = t.get_window_extent(r)
        return max(0.0, box.x0 - e.x0) + max(0.0, e.x1 - box.x1)

    for text in [t.get_text()] + list(alts):
        for flip in (False, True):
            if put(text, flip) <= 0:
                return
    last = ([t.get_text()] + list(alts))[-1]
    put(last, put(last, True) < put(last, False))


def fit_corner(t, alts=(), over=False):
    """E4d: a text in a corner of its panel goes to the first corner where it covers no data, from where the chart put
    it, then top right, top left, bottom right, bottom left (fitText.ts' freeCorner); K18c: then each shorter form of
    it (alts) in the same corners, clear of a legend too; with none free it stays where it was, on a backing of the
    panel's colour. K28 (over): clear of the guide lines too, and with no corner free over the panel's top edge. Run again once the legend is placed (the panels may have moved)."""
    fig.canvas.draw()
    r = fig.canvas.get_renderer()
    off = t.anncoords == "offset points"
    if not hasattr(t, "inl_first"):
        t.inl_first = ([t.get_text()] + list(alts), tuple(t.xy), tuple(t.xyann), t.get_ha(), t.get_va())
    forms, xy, xyann, ha, va = t.inl_first
    t.set_bbox(None)
    dx, dy = (abs(xyann[0]), abs(xyann[1])) if off else (0, 0)
    for text in forms:
        t.set_text(text)
        for cx, cy in [xy] + [c for c in [(1, 1), (0, 1), (1, 0), (0, 0)] if c != xy]:
            t.xy = (cx, cy)
            t.xyann = (-dx if cx == 1 else dx, -dy if cy == 1 else dy) if off else (cx, cy)
            t.set_ha("right" if cx == 1 else "left")
            t.set_va("top" if cy == 1 else "bottom")
            if not covers(t.get_window_extent(r), legends=True, guides=over):
                return
    t.set_text(forms[0])
    if over:
        t.xy, t.xyann = (1, 1), (0, 2)
        t.set_ha("right")
        t.set_va("bottom")
        return
    t.xy, t.xyann = xy, xyann
    t.set_ha(ha)
    t.set_va(va)
    t.set_bbox(dict(facecolor=t.axes.get_facecolor(), alpha=0.85, edgecolor="none", pad=1))


def fit_mark(t):
    """A marker's label in its automatic place is kept whole in its panel, as the drawn figure keeps it: left of its
    point when it would run out on the right, lower when it would run out at the top. Run again once the legend is
    placed."""
    fig.canvas.draw()
    if not hasattr(t, "inl_first"):
        t.inl_first = tuple(t.xyann)
    dx, dy = t.inl_first
    pt, box = 72 / fig.dpi, t.axes.bbox
    pad = t.get_window_extent().x0 - t.get_bbox_patch().get_window_extent().x0 + 1

    def put(ha, x, y):
        t.set_ha(ha)
        t.xyann = (x, y)
        return t.get_window_extent()

    e = put("left", dx, dy)
    if e.x1 + pad > box.x1:
        e = put("right", -dx, dy)
        if e.x0 - pad < box.x0:
            e = put("right", -dx + (box.x0 - e.x0 + pad) * pt, dy)
    if e.y1 + pad > box.y1:
        put(t.get_ha(), t.xyann[0], dy - (e.y1 + pad - box.y1) * pt)


def fit_point(t, sides=4, alts=(), drop=False):
    """K18c (BL496): a point's label (the Allan chart's minimum, the drift model's t_ref) goes to the first side of its
    point where it covers no data or legend and stays inside its panel: where the chart put it, then mirrored left to
    right, up to down (a text on the x axis's line: to the panel's other edge), both, then each shorter form (alts) the
    same way; sides=1 (a run's name) keeps its place. With none free it stays where it was, on a backing of the
    panel's colour, or (drop: the legend names its point in the same words) is left out. Run again once the legend
    is placed."""
    fig.canvas.draw()
    r = fig.canvas.get_renderer()
    box = t.axes.get_window_extent(r)
    if not hasattr(t, "inl_first"):
        t.inl_first = (tuple(t.xy), tuple(t.xyann), t.get_ha(), t.get_va(), [t.get_text()] + list(alts))
    xy, (dx, dy), ha, va, forms = t.inl_first
    edge = t.xycoords != "data"
    off = t.anncoords == "offset points"
    t.set_bbox(None)
    t.set_visible(True)
    for text in forms:
        t.set_text(text)
        for fx, fy in [(False, False), (True, False), (False, True), (True, True)][:sides]:
            t.xy = (xy[0], 1 - xy[1]) if fy and edge else xy
            t.xyann = (-dx if fx else dx, -dy if fy else dy) if off else t.xy
            t.set_ha({"left": "right", "right": "left"}.get(ha, ha) if fx else ha)
            t.set_va({"top": "bottom", "bottom": "top"}.get(va, va) if fy else va)
            e = t.get_window_extent(r)
            if e.x0 >= box.x0 - 0.5 and e.x1 <= box.x1 + 0.5 and e.y0 >= box.y0 - 0.5 and e.y1 <= box.y1 + 0.5 and not covers(e, legends=True):
                return
    t.set_text(forms[0])
    t.xy, t.xyann = xy, (dx, dy) if off else xy
    t.set_ha(ha)
    t.set_va(va)
    if drop:
        t.set_visible(False)
    else:
        t.set_bbox(dict(facecolor=t.axes.get_facecolor(), alpha=0.85, edgecolor="none", pad=1))


def legend_above(handles, labels, frameon=True):
    """The legend above the panels in as many columns as fit the width: outside them, or, under the figure's title
    (whose place an outside legend would share), over the top panel and no wider than it."""
    top = max(PANELS, key=lambda a: a.get_position().y1)
    # K28: a text of the chart written over the top panel (fit_corner's over) keeps a gap to the legend, which moves up.
    over = any(a.get_visible() and a.get_text().strip() and not str(a.get_gid()).startswith("n") and a.get_window_extent().y0 >= top.bbox.y1 - 1 for a in top.texts)
    for cols in range(min(len(labels), 6), 0, -1):
        if fig._suptitle is not None and fig._suptitle.get_text().strip():
            # Under the figure's title: over the top panel and its letter, no wider than the panel (the layout would
            # make every panel narrower for it).
            # K28: with a text of the chart written over it (fit_corner's over).
            above = [t for t in [top.title, top._left_title, top._right_title] + [a for a in top.texts if a.get_window_extent().y0 >= top.bbox.y1 - 1] if t.get_text().strip()]
            lift = max([0] + [t.get_window_extent().y1 - top.bbox.y1 for t in above])
            at = top.transAxes + matplotlib.transforms.ScaledTranslation(0, lift / fig.dpi, fig.dpi_scale_trans)
            leg = top.legend(handles, labels, loc="lower center", bbox_to_anchor=(0.5, 1.0), bbox_transform=at, ncols=cols, frameon=frameon)
            leg.set_in_layout(False)
            fig.canvas.draw()
            fits = leg.get_window_extent().width <= top.bbox.width
            leg.set_in_layout(True)
        else:
            try:
                leg = fig.legend(handles, labels, loc="outside upper center", ncols=cols, frameon=frameon, borderaxespad=0.25 if over else None)
            except ValueError:  # matplotlib before 3.7: over the top panel
                leg = top.legend(handles, labels, loc="lower center", bbox_to_anchor=(0.5, 1.0), ncols=cols, frameon=frameon)
            fig.canvas.draw()
            fits = leg.get_window_extent().width <= fig.bbox.width - 4
        if cols == 1 or fits:
            leg.outside = True
            fig.canvas.draw()
            return leg
        leg.remove()


def clear(leg):
    """Whether a legend inside a panel covers no data and no text and is no larger than its panel (the layout would make
    the panel smaller for it)."""
    e, b = leg.get_window_extent(), leg.axes.bbox
    return e.width <= b.width + 1 and e.height <= b.height + 1 and not covers(e, texts=True)


def place_legend(ax, handles, labels, loc, ncols=1, frameon=True, keep=False):
    """The legend at loc when the place was chosen (keep: moved only as far as it takes to be whole in the figure),
    else at loc or the first corner of its panel where it covers no data and no text (E4d), else above the panels in
    as many columns as fit the width."""
    leg = ax.legend(handles, labels, loc=loc, ncols=ncols, frameon=frameon)
    fig.canvas.draw()
    if keep:
        e, f = leg.get_window_extent(), fig.bbox
        dx = min(0, f.x1 - 2 - e.x1) or max(0, f.x0 + 2 - e.x0)
        dy = min(0, f.y1 - 2 - e.y1) or max(0, f.y0 + 2 - e.y0)
        if dx or dy:
            # Its lower left corner at the moved place, in figure fractions (the same at every dpi).
            leg.set_bbox_to_anchor(((e.x0 + dx - f.x0) / f.width, (e.y0 + dy - f.y0) / f.height), transform=fig.transFigure)
            leg._loc, leg.borderaxespad = 3, 0
            fig.canvas.draw()
        return leg
    for alt in [loc, "upper right", "upper left", "lower left", "lower right"]:
        if alt != loc:
            leg.remove()
            leg = ax.legend(handles, labels, loc=alt, ncols=ncols, frameon=frameon)
            fig.canvas.draw()
        if clear(leg):
            return leg
    leg.remove()
    return legend_above(handles, labels, frameon)
`;

/** K27b (BL593): a stack's legend: its places in order (the drawn figure's first), else above, as `place_legend` does. */
export const STACK_LEGEND_HELPER = `
def place_stack_legend(places, handles, labels, ncols=1, frameon=True):
    """The legend of charts stacked in one figure at the first of places (panel, corner) where it covers no data and no
    text, else above the panels in as many columns as fit the width."""
    for a, loc in places:
        leg = a.legend(handles, labels, loc=loc, ncols=ncols, frameon=frameon)
        fig.canvas.draw()
        if clear(leg):
            return leg
        leg.remove()
    return legend_above(handles, labels, frameon)
`;

/** The check run's branch: one JSON line with the figure, its panels, every artist by gid, and the boxes. */
export const CHECK = `
if os.environ.get("INL_PY_CHECK") == "1":
    # The check run (scripts/harness/inl/check-py.mjs): every artist drawn, with its data and look, as one JSON line;
    # the legend's and the notes' boxes and every data point drawn, in display px of the figure (origin bottom left).
    import json
    import math
    import re
    from matplotlib.colors import to_hex

    fig.canvas.draw()

    def nums(v):
        return [float(a) if math.isfinite(a) else repr(float(a)) for a in np.ravel(np.asarray(v, dtype=float))]

    def n1(v):
        return None if v is None else float(v) if math.isfinite(float(v)) else repr(float(v))

    def colour(c):
        return to_hex(c, keep_alpha=True)

    def box(e):
        return None if e is None else [round(float(e.x0), 2), round(float(e.y0), 2), round(float(e.x1), 2), round(float(e.y1), 2)]

    def artist(a):
        out = {"gid": a.get_gid(), "type": type(a).__name__, "axes": PANELS.index(a.axes) if a.axes in PANELS else -1, "alpha": n1(a.get_alpha())}
        if isinstance(a, matplotlib.lines.Line2D):
            dash = a._dash_pattern
            out.update(x=nums(a.get_xdata()), y=nums(a.get_ydata()), color=colour(a.get_color()), lw=n1(a.get_linewidth()),
                       dash=None if dash[1] is None else [float(d) for d in dash[1]], marker=str(a.get_marker()), ms=n1(a.get_markersize()),
                       label=a.get_label(), data=a.get_transform() == a.axes.transData)
        elif isinstance(a, matplotlib.patches.StepPatch):
            values, edges, _ = a.get_data()
            out.update(y=nums(values), edges=nums(edges), color=colour(a.get_facecolor()), label=a.get_label())
        elif isinstance(a, matplotlib.patches.Rectangle):
            out.update(x=n1(a.get_x()), y=n1(a.get_y()), w=n1(a.get_width()), h=n1(a.get_height()), color=colour(a.get_facecolor()), label=a.get_label())
        elif isinstance(a, matplotlib.patches.Polygon):
            out.update(xy=[nums(p) for p in a.get_xy()], color=colour(a.get_facecolor()), label=a.get_label())
        elif isinstance(a, matplotlib.collections.QuadMesh):
            c = a.get_coordinates()
            out.update(z=nums(np.ma.filled(np.ma.asarray(a.get_array(), dtype=float), np.nan)), xe=nums(c[0, :, 0]), ye=nums(c[:, 0, 1]),
                       colours=[colour(v) for v in a.cmap.colors], bounds=nums(a.norm.boundaries), color="#000000")
        elif isinstance(a, matplotlib.collections.LineCollection):
            out.update(segments=[[nums(p) for p in s] for s in a.get_segments()], color=colour(a.get_color()[0]), lw=n1(a.get_linewidth()[0]),
                       dash=[None if d[1] is None else [float(v) for v in d[1]] for d in a.get_linestyle()][0], label=a.get_label())
        elif isinstance(a, matplotlib.collections.PolyCollection):
            out.update(paths=[[nums(p) for p in path.vertices] for path in a.get_paths()], color=colour(a.get_facecolor()[0]), lw=n1(a.get_linewidth()[0]) if len(a.get_linewidth()) else None, label=a.get_label())
        elif isinstance(a, matplotlib.text.Text):
            xy = a.xy if isinstance(a, matplotlib.text.Annotation) else a.get_position()
            out.update(text=a.get_text(), xy=nums(xy), color=colour(a.get_color()), size=n1(a.get_fontsize()), weight=str(a.get_fontweight()), box=box(note_box(a)))
            # K18c (BL496): a chart's own text (not a note) is clear of every data point and line drawn, or backed.
            if a.axes in PANELS and not re.match(r"n[0-9]", str(a.get_gid())):
                # K28: one over its panel's top edge is outside the panel, and drawn.
                nb = note_box(a) or (a.get_window_extent() if a.get_gid() in OVER else None)
                out.update(backed=a.get_bbox_patch() is not None, shown=bool(a.get_visible()) and nb is not None, clear=not a.get_visible() or nb is None or not covers(nb, pad=0.5, legends=a.get_gid() in OVER, guides=a.get_gid() in OVER))
            arrow = getattr(a, "arrow_patch", None)
            if arrow is not None:
                out.update(leader=str(arrow.get_linestyle()))
        if a.get_gid() in DATA and a.axes in PANELS:
            pts, rects = points_of(a, False)
            out.update(px=[round(float(v), 2) for v in np.ravel(pts)], rects=[[round(float(v), 2) for v in r] for r in rects])
        return out

    def ticks_of(ax):
        """K18c (BL496): the boxes of the tick labels shown in view, x then y."""
        b = ax.bbox
        mid = lambda e, v: (e.x0 + e.x1) / 2 if v else (e.y0 + e.y1) / 2
        xs = [t.get_window_extent() for t in ax.get_xticklabels() if t.get_visible() and t.get_text().strip()]
        ys = [t.get_window_extent() for t in ax.get_yticklabels() if t.get_visible() and t.get_text().strip()]
        return [[box(e) for e in xs if b.x0 - 1 <= mid(e, True) <= b.x1 + 1], [box(e) for e in ys if b.y0 - 1 <= mid(e, False) <= b.y1 + 1]]

    def look_of(ax):
        def on(ticks):
            return any(t.gridline.get_visible() for t in ticks)
        xt, yt = ax.xaxis.get_major_ticks(), ax.yaxis.get_major_ticks()
        return {"grid": [on(xt), on(yt), on(ax.xaxis.get_minor_ticks()), on(ax.yaxis.get_minor_ticks())],
                "spines": [bool(ax.spines[s].get_visible()) for s in ("left", "right", "top", "bottom")],
                "tickdir": [getattr(xt[0], "_tickdir", None) if xt else None, getattr(yt[0], "_tickdir", None) if yt else None],
                "mirror": [bool(xt) and bool(xt[0].tick2line.get_visible()), bool(yt) and bool(yt[0].tick2line.get_visible())],
                "edge": colour(ax.spines["left"].get_edgecolor())}

    leg = LEGEND
    sup = getattr(fig, "_suptitle", None)
    print("INL_PY_CHECK " + json.dumps({
        "size": [float(v) for v in fig.get_size_inches()],
        "dpi": DPI,
        "figPx": [float(fig.bbox.width), float(fig.bbox.height)],
        "axes": [{"xlim": nums(ax.get_xlim()), "ylim": nums(ax.get_ylim()), "xscale": ax.get_xscale(), "yscale": ax.get_yscale(),
                  "xlabel": ax.get_xlabel(), "ylabel": ax.get_ylabel(), "box": box(ax.bbox),
                  "ylabelBox": box(ax.yaxis.label.get_window_extent()) if ax.get_ylabel() else None,
                  "legend": [t.get_text() for t in ax.get_legend().get_texts()] if ax.get_legend() else None, "look": look_of(ax), "ticks": ticks_of(ax), "title": ax.get_title(loc="left")} for ax in PANELS],
        "bars": [[box(t.get_window_extent()) for t in a.yaxis.get_ticklabels() if t.get_text()] for a in fig.axes if a not in PANELS],
        "legend": None if leg is None else {"box": box(leg.get_window_extent()), "outside": bool(getattr(leg, "outside", False)), "texts": [t.get_text() for t in leg.get_texts()]},
        "textBoxes": [box(matplotlib.transforms.Bbox.from_extents(*b)) for b in text_boxes()],
        "title": PANELS[0].get_title(loc="left"),
        "figtitle": sup.get_text() if sup is not None else PANELS[0].get_title(),
        "figtitleBox": box(sup.get_window_extent()) if sup is not None else box(PANELS[0].title.get_window_extent()) if PANELS[0].get_title() else None,
        "legendCols": getattr(leg, "_ncols", None) if leg is not None else None,
        "legendFrame": bool(leg.get_frame_on()) if leg is not None else None,
        "artists": [artist(a) for a in fig.findobj(lambda a: a.get_gid() is not None and a is not fig)],
        "font": plt.rcParams["font.serif"][0],
    }))
`;
