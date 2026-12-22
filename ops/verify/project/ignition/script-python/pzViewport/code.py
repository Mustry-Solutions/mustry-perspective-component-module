# Per-user viewport restore for the Pan & Zoom View: the reference script behind
# the "Opens where you left it" recipe in docs/components/pan-zoom-view.md.
#
# One String memory tag per user and screen, [default]PanZoom/Viewports/<user>/<screen>,
# holds the viewport as JSON: {"zoom": z, "center": {"x": x, "y": y}}. The
# component stores nothing itself; any user-scoped store works the same way
# (a database row keyed by user name, for example).

BASE = "[default]PanZoom/Viewports"

log = system.util.getLogger("MustryPanZoom.verify")


SAFE = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"


def _encode(text):
    # Keeps ASCII letters and digits and escapes everything else, "_" included,
    # as "_" plus four hex digits. Every name maps to its own tag name: "j.doe",
    # "j-doe" and "j_doe" stay apart.
    return "".join(c if c in SAFE else "_%04x" % ord(c) for c in text)


def _path(user, screen):
    # A folder per user keeps (user, screen) pairs apart. No login: the
    # anonymous folder, a name _encode never produces ("n" is not hex).
    folder = _encode(user) if user else "_anonymous"
    return "%s/%s/%s" % (BASE, folder, _encode(screen))


def save(user, screen, zoom, x, y):
    """Store the viewport. Called from the component's state change script."""
    path = _path(user, screen)
    value = system.util.jsonEncode({"zoom": zoom, "center": {"x": x, "y": y}})
    if not system.tag.exists(path):
        folder, name = path.split("/")[-2:]
        tag = {"name": name, "tagType": "AtomicTag", "valueSource": "memory", "dataType": "String", "value": value}
        # "m" merges, so the folders are created once and other users' tags stay
        r = system.tag.configure("[default]", [{"name": "PanZoom", "tagType": "Folder", "tags": [
            {"name": "Viewports", "tagType": "Folder", "tags": [
                {"name": folder, "tagType": "Folder", "tags": [tag]}]}]}], "m")
        bad = [str(res) for res in r if not res.isGood()]
        if bad:
            log.warn("PanZoom viewport tag: %s" % ",".join(bad))
        return
    system.tag.writeBlocking([path], [value])


def load(user, screen):
    """The stored viewport as a dict, or None when there is nothing to restore."""
    path = _path(user, screen)
    if not system.tag.exists(path):
        return None
    qv = system.tag.readBlocking([path])[0]
    if not qv.quality.isGood() or not qv.value:
        return None
    return system.util.jsonDecode(qv.value)


def forget(user, screen):
    path = _path(user, screen)
    if system.tag.exists(path):
        system.tag.writeBlocking([path], [""])
