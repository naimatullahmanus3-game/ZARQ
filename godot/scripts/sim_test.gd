extends SceneTree

## Headless sanity test for the Godot Phase 1 slice.
##
## It checks that the shared balance file loads, that the zone timeline is
## within the design target, and that the weapon table matches the numbers the
## design docs promise. Run with:
##
##   godot --headless --path godot --script res://scripts/sim_test.gd

var failures := 0


func _initialize() -> void:
	var balance: Node = load("res://scripts/balance.gd").new()
	balance.name = "Balance"
	root.add_child(balance)

	if not balance.load_balance():
		fail("balance file failed to load")
		_finish()
		return

	check(
		"zone timeline is 20-24 min",
		balance.zone_timeline_seconds() >= 20.0 * 60.0 and balance.zone_timeline_seconds() <= 24.0 * 60.0,
		"%.1f min" % (balance.zone_timeline_seconds() / 60.0),
	)
	check("weapon table has 5 classes", balance.weapon_ids().size() == 5, "%d weapons" % balance.weapon_ids().size())
	check(
		"AR-4 body damage is 12",
		float(balance.weapon("AR-4").get("bodyDamage", -1.0)) == 12.0,
		str(balance.weapon("AR-4").get("bodyDamage")),
	)
	check(
		"perception range is 120m",
		float(balance.perception.get("viewRange", -1.0)) == 120.0,
		str(balance.perception.get("viewRange")),
	)
	check(
		"squad size is 3",
		int(balance.squad.get("size", -1)) == 3,
		str(balance.squad.get("size")),
	)

	_finish()


func check(name: String, passed: bool, detail: String) -> void:
	if passed:
		print("PASS  %s\n      %s" % [name, detail])
	else:
		failures += 1
		print("FAIL  %s\n      %s" % [name, detail])


func fail(name: String) -> void:
	failures += 1
	print("FAIL  %s" % name)


func _finish() -> void:
	if failures > 0:
		print("\n%d check(s) failed." % failures)
		quit(1)
	else:
		print("\nAll checks passed.")
		quit(0)
