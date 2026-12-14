extends Node3D

## Entry point for the Godot Phase 1 slice.
##
## The slice's job is to prove that the Godot build reads the same balance
## data as the web prototype and produces the same weapon table and zone
## timeline. Gameplay parity comes next, one system at a time.

func _ready() -> void:
	print("ZARQ — Godot Phase 1 slice")
	print("balance version: ", Balance.data.get("version", "?"))
	print("weapons: ", Balance.weapon_ids())
	print("zone timeline: %.1f min" % (Balance.zone_timeline_seconds() / 60.0))
	for id in Balance.weapon_ids():
		var w: Dictionary = Balance.weapon(id)
		print("  %-10s %-8s dmg %-3d rpm %-4d mag %-3d range %d" % [
			id,
			w.get("class", "?"),
			int(w.get("bodyDamage", 0)),
			int(w.get("rpm", 0)),
			int(w.get("mag", 0)),
			int(w.get("range", 0)),
		])
