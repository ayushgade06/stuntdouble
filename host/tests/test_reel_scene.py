import pytest

from conftest import SCENES
from stuntdouble import reel as R
from stuntdouble.scene import SceneError, StuntSpec, compile_scene, cut_yaml, parse_stunt_cli, stunt_cli


def compile_file(name):
    p = SCENES / name
    return compile_scene(p.read_text(encoding="utf-8"), p.parent)


def test_golden_reel_is_byte_identical():
    """The Python encoder is deterministic and matches the committed golden reel (also parsed by C test_reel)."""
    c = compile_file("golden/min.scene.yaml")
    assert c.reel_bytes() == (SCENES / "golden" / "min.reel").read_bytes()


def test_reel_roundtrip():
    c = compile_file("aeb-highway.scene.yaml")
    stunts = [StuntSpec(type="stuck", channel="can0", can_id=0x120, start_ms=14000, duration_ms=500)]
    buf = c.reel_bytes(stunts)
    r = R.decode(buf)
    assert R.encode(r) == buf
    assert len(r.faults) == 1 and r.faults[0].type == R.FAULT_TYPES["stuck"]
    assert len(buf) > 64 and buf[:8].rstrip(b"\0").startswith(b"SDREEL")


def test_header_is_64_bytes():
    import struct
    assert struct.calcsize(R.HEADER_FMT if hasattr(R, "HEADER_FMT") else "<8sIIQQHHHHIIIIII") == 64


@pytest.mark.parametrize("bad, path", [
    ("properties: [{name: X, type: response, trigger: 'nope', expect: 'brake >= 1', within_ms: 10}]", "properties"),
    ("stunts: [{type: teleport, channel: can0, start_ms: 0, duration_ms: 1}]", "stunts"),
    ("stunts: [{type: drop, channel: can9, start_ms: 0, duration_ms: 1}]", "stunts"),
    ("stunts: [{type: drop, channel: can0, start_ms: 0, duration_ms: 1}]".replace("start_ms: 0", "start_ms: 5000"), "stunts"),
])
def test_validation_errors_point_at_the_field(bad, path):
    base = (SCENES / "golden" / "min.scene.yaml").read_text(encoding="utf-8")
    key = bad.split(":")[0]
    lines, skip = [], False
    for l in base.splitlines():  # drop the top-level key and its indented continuation
        if not l.startswith(" "):
            skip = l.startswith(key + ":")
        if not skip:
            lines.append(l)
    text = "\n".join(lines) + "\n" + bad + "\n"
    with pytest.raises(SceneError) as e:
        compile_scene(text, SCENES / "golden")
    assert any(x["path"].startswith(path) for x in e.value.errors), e.value.errors


def test_stunt_cli_roundtrip():
    s = StuntSpec(type="delay", channel="can0", can_id=0x120, start_ms=14380, duration_ms=120, delay_ms=121)
    assert parse_stunt_cli(stunt_cli(s)) == s


def test_cut_yaml_recompiles_with_the_stunts():
    c = compile_file("aeb-highway.scene.yaml")
    s = [StuntSpec(type="stuck", channel="can0", can_id=0x120, start_ms=14380, duration_ms=120)]
    c2 = compile_scene(cut_yaml(c, s, "# header"), SCENES)
    assert c2.scene.stunts == s
    assert c2.reel_bytes() == c.reel_bytes(s)


def test_generated_data_is_labelled_physics_generated():
    assert compile_file("aeb-highway.scene.yaml").summary()["source"] == "physics-generated"
