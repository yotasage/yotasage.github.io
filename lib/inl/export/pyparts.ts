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


def drawn_points(dense):
    """Every data artist's points drawn inside its panel, and the bars' boxes."""
    pts, boxes = [np.zeros((0, 2))], []
    for a in fig.findobj(lambda a: a.get_gid() in DATA and a.axes in PANELS):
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


def covers(e, pad=1.0):
    """Whether the box e (display px) covers a data point, a line, a bar or a note."""
    pts, boxes = drawn_points(True)
    for a in fig.findobj(lambda a: isinstance(a, matplotlib.text.Text) and str(a.get_gid()).startswith("n")):
        b = note_box(a)
        if b is not None:
            boxes.append((b.x0, b.y0, b.x1, b.y1))
    x0, y0, x1, y1 = e.x0 - pad, e.y0 - pad, e.x1 + pad, e.y1 + pad
    if ((pts[:, 0] > x0) & (pts[:, 0] < x1) & (pts[:, 1] > y0) & (pts[:, 1] < y1)).any():
        return True
    return any(b[0] < x1 and b[2] > x0 and b[1] < y1 and b[3] > y0 for b in boxes)


def fit_labels():
    """A y label longer than its panel is high is broken at the space nearest its middle."""
    fig.canvas.draw()
    for ax in PANELS:
        lab = ax.yaxis.label
        t = lab.get_text()
        if " " in t and "\\n" not in t and lab.get_window_extent().height > ax.bbox.height:
            cut = min((i for i, ch in enumerate(t) if ch == " "), key=lambda i: abs(i - len(t) / 2))
            lab.set_text(t[:cut] + "\\n" + t[cut + 1:])


def place_legend(ax, handles, labels, loc, ncols=1, frameon=True, keep=False):
    """The legend at loc when it covers no data or the place was chosen (keep), else above the panels in as many
    columns as fit the width."""
    leg = ax.legend(handles, labels, loc=loc, ncols=ncols, frameon=frameon)
    if keep:
        return leg
    fig.canvas.draw()
    if not covers(leg.get_window_extent()):
        return leg
    leg.remove()
    for cols in range(min(len(labels), 6), 0, -1):
        try:
            leg = fig.legend(handles, labels, loc="outside upper center", ncols=cols, frameon=frameon)
        except ValueError:  # matplotlib before 3.7: over the top panel
            leg = ax.legend(handles, labels, loc="lower center", bbox_to_anchor=(0.5, 1.0), ncols=cols, frameon=frameon)
        leg.outside = True
        fig.canvas.draw()
        if cols == 1 or leg.get_window_extent().width <= fig.bbox.width - 4:
            return leg
        leg.remove()
`;

/** The check run's branch: one JSON line with the figure, its panels, every artist by gid, and the boxes. */
export const CHECK = `
if os.environ.get("INL_PY_CHECK") == "1":
    # The check run (scripts/harness/inl/check-py.mjs): every artist drawn, with its data and look, as one JSON line;
    # the legend's and the notes' boxes and every data point drawn, in display px of the figure (origin bottom left).
    import json
    import math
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
            arrow = getattr(a, "arrow_patch", None)
            if arrow is not None:
                out.update(leader=str(arrow.get_linestyle()))
        if a.get_gid() in DATA and a.axes in PANELS:
            pts, rects = points_of(a, False)
            out.update(px=[round(float(v), 2) for v in np.ravel(pts)], rects=[[round(float(v), 2) for v in r] for r in rects])
        return out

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
                  "legend": [t.get_text() for t in ax.get_legend().get_texts()] if ax.get_legend() else None, "look": look_of(ax)} for ax in PANELS],
        "legend": None if leg is None else {"box": box(leg.get_window_extent()), "outside": bool(getattr(leg, "outside", False)), "texts": [t.get_text() for t in leg.get_texts()]},
        "title": PANELS[0].get_title(loc="left"),
        "figtitle": sup.get_text() if sup is not None else PANELS[0].get_title(),
        "figtitleBox": box(sup.get_window_extent()) if sup is not None else box(PANELS[0].title.get_window_extent()) if PANELS[0].get_title() else None,
        "legendCols": getattr(leg, "_ncols", None) if leg is not None else None,
        "legendFrame": bool(leg.get_frame_on()) if leg is not None else None,
        "artists": [artist(a) for a in fig.findobj(lambda a: a.get_gid() is not None and a is not fig)],
        "font": plt.rcParams["font.serif"][0],
    }))
`;
