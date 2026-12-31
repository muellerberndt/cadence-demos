import math

import numpy as np
import pytest

from spider.body import Spider
from spider.model import JOINTS, LEGS
from spider.senses import PER, Senses


def test_the_senses_read_joints_setpoints_motion_and_tilt_and_the_feet():
    senses = Senses()
    spider = Spider()
    for _ in range(2):                            # born with the soles on the floor: the heavy rear rocks back once,
        spider.step([1] * JOINTS)                 # and two moments of weight plant them all
    row = senses.observe(spider)
    assert row.shape == (1, senses.inputs) == (1, 52 * PER + LEGS)
    assert np.all((row >= 0) & (row <= 1))
    assert row[0, -LEGS:].tolist() == [1.0] * LEGS
    assert len(senses.input_names()) == senses.inputs


def test_a_tilted_body_reads_its_roll():
    spider = Spider()
    angle = 0.4
    spider.data.qpos[3:7] = [np.cos(angle / 2), np.sin(angle / 2), 0, 0]
    import mujoco
    mujoco.mj_forward(spider.model, spider.data)
    roll, pitch = spider.tilt()
    assert roll == np.float64(roll) and abs(roll - angle) < 1e-9 and abs(pitch) < 1e-9


def test_compass_and_ground_are_options():
    assert Senses(compass=True, ground=True).inputs == Senses().inputs + 4 * PER


def _rolled(angle):
    import mujoco
    spider = Spider()
    spider.data.qpos[3:7] = [np.cos(angle / 2), np.sin(angle / 2), 0, 0]
    mujoco.mj_forward(spider.model, spider.data)
    return spider


def test_the_up_sense_tells_the_back_from_a_side_where_roll_cannot():
    """Roll is coded over +-pi/2 and clamped: on the back it reads as a side, and which side
    flips as the roll crosses pi. The up sense reads the back as the back."""
    plain, up = Senses(), Senses(up=True)
    assert up.inputs == plain.inputs + 3 * PER and up.names[-3:] == ["up_fwd", "up_left", "up_up"]
    side, back_left, back_right = _rolled(np.pi / 2), _rolled(np.pi - 0.05), _rolled(-np.pi + 0.05)
    roll = slice(plain.names.index("roll") * PER, (plain.names.index("roll") + 1) * PER)
    assert np.allclose(plain.observe(side)[0, roll], plain.observe(back_left)[0, roll])    # the back reads as a side
    assert not np.allclose(plain.observe(back_left)[0, roll], plain.observe(back_right)[0, roll])   # and flickers
    assert np.allclose(Spider().up(), [0, 0, 1])
    assert np.allclose(side.up(), [0, 1, 0], atol=1e-9)         # rolled left side up, lying on the right: up is to its left
    assert back_left.up()[2] < -0.99 and back_right.up()[2] < -0.99
    tail = slice(plain.code.inputs, plain.code.inputs + 3 * PER)
    near = np.abs(up.observe(back_left)[0, tail] - up.observe(back_right)[0, tail]).max()
    flip = np.abs(plain.observe(back_left)[0, roll] - plain.observe(back_right)[0, roll]).max()
    apart = np.abs(up.observe(side)[0, tail] - up.observe(back_left)[0, tail]).max()
    assert near < 0.25 and flip > 0.9 and apart > 0.9     # 0.1 rad apart on the back: near for up, a flip for roll


def test_the_load_sense_reads_how_much_each_foot_carries():
    """Standing on all eight feet, the loads sum to the body's weight and the soles' adhesion (each
    sole on the floor pressed by its pull as by weight); a foot lifted reads 0 and its weight goes
    to the feet still down, which the contact flag alone cannot tell."""
    from spider.model import ADHESION
    plain, load = Senses(), Senses(load=True)
    assert load.inputs == plain.inputs + LEGS * PER and load.names[-LEGS:] == [f"load{i}" for i in range(LEGS)]
    spider = Spider()
    for _ in range(40):
        spider.step([1] * JOINTS)
    standing = spider.foot_loads()
    pressed = 1.0 + LEGS * ADHESION / spider._weight
    assert spider.planted().all() and abs(standing.sum() - pressed) < 0.02 and (standing > 0).all()
    commands = np.ones((LEGS, 3), dtype=int)
    commands[[0, 2, 5, 7], 1] = 2                       # four hips lift
    for _ in range(15):
        spider.step(commands.reshape(-1))
    lifted = spider.foot_loads()
    assert (lifted[~spider.planted()] == 0).all() and lifted.max() > standing.max()
    tail = slice(plain.code.inputs, plain.code.inputs + LEGS * PER)
    assert load.observe(spider).shape == (1, load.inputs) and load.observe(spider)[0, tail].any()


def test_the_touch_sense_tells_an_obstacle_from_the_floor():
    """Under random commands the touch is always quiet on the plane and the waves, whatever slanted
    normals the height field's edges give, and on the rocks it is up only beside steep ground."""
    import mujoco
    from spider.body import TOUCHES, rock
    plain, touch = Senses(), Senses(touch=True)
    assert touch.inputs == plain.inputs + TOUCHES == plain.inputs + LEGS + 1
    assert touch.input_names()[-2:] == ["touch7", "touch_front"] and len(touch.input_names()) == touch.inputs
    felt = {}
    for arena in ("flat", "hills", "steep", "rocks"):
        spider, rng, felt[arena] = Spider(), np.random.default_rng(0), 0
        if arena == "rocks":                           # laid beside the highest rock near the origin
            cx, cy, height, _ = (np.asarray(v).reshape(-1) for v in rock(*np.meshgrid(np.arange(0, 10), np.arange(0, 10))))
            k = int(np.argmax(height))
            spider.data.qpos[0:2] = (cx[k] - 0.35, cy[k])
            mujoco.mj_forward(spider.model, spider.data)
        spider.set_arena(arena)
        for _ in range(250):
            spider.step(rng.integers(0, 3, JOINTS))
            touches = spider.touches()
            row = touch.observe(spider)
            assert (row[0, -TOUCHES:] == touches).all() and (row[:, :-TOUCHES] == plain.observe(spider)).all()
            felt[arena] += int(touches.any())
            if touches.any():
                xs, ys = np.meshgrid(*(np.arange(v - 0.8, v + 0.8, 0.01) for v in (spider.x, spider.y)))
                rise = max(np.abs(d).max() for d in np.gradient(spider.ground(xs, ys), 0.01))
                assert rise > 0.8                      # there is steep ground within the legs' reach
    assert felt["flat"] == felt["hills"] == felt["steep"] == 0 and felt["rocks"] > 0, felt


def _placed(spider, x, y, heading):
    import mujoco
    spider.data.qpos[0:2] = (x, y)
    spider.data.qpos[3:7] = (math.cos(heading / 2), 0.0, 0.0, math.sin(heading / 2))
    mujoco.mj_forward(spider.model, spider.data)


def test_the_sight_tells_how_far_and_on_which_side_a_shrub_stands():
    from spider.body import SIGHT_RANGE, SIGHTS
    plain, sight = Senses(), Senses(sight=True)
    assert sight.inputs == plain.inputs + SIGHTS * PER and len(sight.input_names()) == sight.inputs
    assert (Spider().sight() == SIGHT_RANGE).all() and (Spider("steep").sight() == SIGHT_RANGE).all()
    spider = Spider()
    spider._shrubs, spider._shrub_rounds = [None], np.array([(1.0, 0.0, 0.1)])          # one, 1 m off, 10 cm round
    for sector, degrees in enumerate((8, 30, 70, 135, -8, -30, -70, -135)):             # its bearing off the heading
        for x, y in ((0.0, 0.0), (0.3, 0.0)):
            _placed(spider, x, y, -math.radians(degrees))
            seen = spider.sight()
            assert seen[sector] == pytest.approx(0.9 - x) and seen.argmin() == sector, (degrees, seen)
    _placed(spider, 0.0, 0.0, 0.0)
    assert (spider.sight() < SIGHT_RANGE).tolist() == [True, False, False, False] * 2   # dead ahead: on both sides
    _placed(spider, 0.0, 0.0, math.pi)
    assert (spider.sight() < SIGHT_RANGE).tolist() == [False, False, False, True] * 2   # and dead behind
    _placed(spider, 1.0, 0.0, 0.0)
    assert (spider.sight() == 0).all()
    _placed(spider, -2.0, 0.0, 0.0)
    assert (spider.sight() == SIGHT_RANGE).all()


def test_the_sight_agrees_with_rays_cast_at_the_shrubs():
    """Against MuJoCo's own rays through the solids, one a degree, at the height a bush is widest;
    the body is held above them, out of the rays' way (the sight reads along the level)."""
    import mujoco
    from spider.body import SHRUB_SOLID, SIGHT_EDGES, SIGHT_RANGE, SIGHTS
    spider = Spider("flat", "many")
    spider.data.qpos[2] = 5.0
    geomid, rng, gaps = np.zeros(1, dtype=np.int32), np.random.default_rng(0), []
    for _ in range(40):
        _placed(spider, *rng.uniform(-8, 8, 2), rng.uniform(-3, 3))
        seen, cast = spider.sight(), np.full(SIGHTS, SIGHT_RANGE)
        for degrees in np.arange(-179.5, 180):
            way = spider.heading + math.radians(degrees)
            at = np.array([spider.x, spider.y, SHRUB_SOLID["bush"][1]])
            far = mujoco.mj_ray(spider.model, spider.data, at, np.array([math.cos(way), math.sin(way), 0.0]), None, 1, -1, geomid)
            if far >= 0 and geomid[0] in spider._shrub_geoms:
                sector = int(np.searchsorted(SIGHT_EDGES, abs(degrees))) - 1 + (SIGHTS // 2 if degrees < 0 else 0)
                cast[sector] = min(cast[sector], far)
        assert (seen <= cast + 1e-6).all()                        # nothing a ray meets is missed
        gaps += (cast - seen)[cast < SIGHT_RANGE].tolist()
    assert len(gaps) > 40 and np.median(gaps) < 0.02, (len(gaps), np.median(gaps))


def test_the_sight_sees_a_high_rock_and_overlooks_the_low():
    """A wall laid into the rocks' height field 0.8 m ahead: seen when it is high, not when it is low."""
    from spider.body import SIGHT_RANGE, TERRAIN_HALF, terrain_step
    spider = Spider("rocks")
    _placed(spider, 0.0, 0.0, 0.0)
    step, field = terrain_step("rocks"), spider.model.hfield_data
    n = round(math.sqrt(field.size))
    for height, ahead in ((0.15, 0.8), (0.03, SIGHT_RANGE)):
        ground = np.zeros((n, n))
        ground[:, round((TERRAIN_HALF + 0.8) / step):round((TERRAIN_HALF + 1.0) / step)] = height   # columns along x
        field[:] = (ground / spider.model.hfield_size[0, 2]).reshape(-1)
        seen = spider.sight()
        assert seen[0] == pytest.approx(ahead, abs=0.07) and seen[4] == seen[0], (height, seen)
        assert seen[3] == seen[7] == SIGHT_RANGE


def test_the_vibration_sense_feels_a_grasshopper_through_the_feet_on_the_floor():
    from spider.body import VIBRATION_RANGE
    spider = Spider()
    for _ in range(10):
        spider.step([1] * JOINTS)
    plain, felt = Senses(), Senses(vibration=True)
    assert felt.inputs == plain.inputs + 8 * PER and len(felt.input_names()) == felt.inputs
    assert not spider.vibrations().any()                       # no grasshopper: quiet
    spider.place_prey(1.0, 0.0)
    v = spider.vibrations()
    planted = spider.planted()
    assert (v[~planted] == 0).all() and (v[planted] > 0).all() and v.max() <= 1.0
    front, rear = v[0], v[3]                                     # L1 nearer the grasshopper ahead than L4
    assert planted[0] and planted[3] and front > rear
    spider.clear_prey()
    spider.place_prey(VIBRATION_RANGE + 2.0, 0.0)               # beyond the range: nothing
    assert not spider.vibrations().any()
    assert felt.observe(spider).shape == (1, felt.inputs)


def test_the_prey_sight_tells_how_far_and_on_which_side_the_nearest_food_is():
    from spider.body import PREY_SIGHT_RANGE, SIGHTS
    plain, seeing = Senses(), Senses(prey_sight=True)
    assert seeing.inputs == plain.inputs + SIGHTS * PER and len(seeing.input_names()) == seeing.inputs
    spider = Spider()
    assert (spider.prey_sight() == PREY_SIGHT_RANGE).all()                  # no food: nothing seen
    spider.place_prey(2.0, 0.0, "beetle")
    for sector, degrees in enumerate((8, 30, 70, 135, -8, -30, -70, -135)):  # the food's bearing off the heading
        _placed(spider, 0.0, 0.0, -math.radians(degrees))
        (cx, cy, *_), = spider._prey_now()
        seen = spider.prey_sight()
        assert seen[sector] == pytest.approx(math.hypot(cx, cy)) and (np.delete(seen, sector) == PREY_SIGHT_RANGE).all(), (degrees, seen)
    row = seeing.observe(spider)
    assert row.shape == (1, seeing.inputs) and (row[:, :plain.code.inputs] == plain.observe(spider)[:, :plain.code.inputs]).all()
    spider.place_prey(-1.0, 0.0)                                             # a nearer one in the same sector wins
    seen = spider.prey_sight()
    assert seen.min() == pytest.approx(min(math.hypot(cx, cy) for cx, cy, *_ in spider._prey_now()))
    spider.clear_prey()
    spider.place_prey(PREY_SIGHT_RANGE + 1.0, 0.0)                           # beyond the range: nothing
    assert (spider.prey_sight() == PREY_SIGHT_RANGE).all()
