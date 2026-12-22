# Per-user viewport restore for the Pan & Zoom View: the reference script behind
# the "Opens where you left it" recipe in docs/components/pan-zoom-view.md.
#
# One String memory tag per user and screen under [default]PanZoom/Viewports
# holds the viewport as JSON: {"zoom": z, "center": {"x": x, "y": y}}. The
# component stores nothing itself; any user-scoped store works the same way
# (a database row keyed by user name, for example).

BASE = "[default]PanZoom/Viewports"

log = system.util.getLogger("MustryPanZoom.verify")


def _name(user, screen):
    raw = "%s__%s" % (user or "anonymous", screen)
    return "".join(c if c.isalnum() else "_" for c in raw)


def save(user, screen, zoom, x, y):
    """Store the viewport. Called from the component's state change script."""
    name = _name(user, screen)
    path = "%s/%s" % (BASE, name)
    value = system.util.jsonEncode({"zoom": zoom, "center": {"x": x, "y": y}})
    if not system.tag.exists(path):
        tag = {"name": name, "tagType": "AtomicTag", "valueSource": "memory", "dataType": "String", "value": value}
        # "m" merges, so the folders are created once and other users' tags stay
        r = system.tag.configure("[default]", [{"name": "PanZoom", "tagType": "Folder", "tags": [
            {"name": "Viewports", "tagType": "Folder", "tags": [tag]}]}], "m")
        bad = [str(res) for res in r if not res.isGood()]
        if bad:
            log.warn("PanZoom viewport tag: %s" % ",".join(bad))
        return
    system.tag.writeBlocking([path], [value])


def load(user, screen):
    """The stored viewport as a dict, or None when there is nothing to restore."""
    path = "%s/%s" % (BASE, _name(user, screen))
    if not system.tag.exists(path):
        return None
    qv = system.tag.readBlocking([path])[0]
    if not qv.quality.isGood() or not qv.value:
        return None
    return system.util.jsonDecode(qv.value)


def forget(user, screen):
    path = "%s/%s" % (BASE, _name(user, screen))
    if system.tag.exists(path):
        system.tag.writeBlocking([path], [""])
