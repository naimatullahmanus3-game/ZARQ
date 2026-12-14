extends Node

## Loads the shared balance data.
##
## `shared/balance.json` at the repository root is the single source of truth
## for weapons, zone steps, perception, squad and storm tuning. The Godot
## build reads it instead of hard-coding numbers, so a balance change made in
## the web prototype is available here on the next run.

## `godot/data/balance.json` is a verbatim copy of `shared/balance.json` at
## the repository root, refreshed by `scripts/sync-balance.ts`. Godot cannot
## read outside its project directory, so the copy exists — and the acceptance
## harness fails if the two ever drift apart.

const BALANCE_PATH := "res://data/balance.json"

var data: Dictionary = {}
var weapons: Dictionary = {}
var zone_steps: Array = []
var zone_target_scale: Array = []
var perception: Dictionary = {}
var squad: Dictionary = {}
var storm: Dictionary = {}
var match_config: Dictionary = {}


func _ready() -> void:
	load_balance()


func load_balance() -> bool:
	if not FileAccess.file_exists(BALANCE_PATH):
		push_error("Balance file missing at %s" % BALANCE_PATH)
		return false
	var text := FileAccess.get_file_as_string(BALANCE_PATH)
	var parsed: Variant = JSON.parse_string(text)
	if typeof(parsed) != TYPE_DICTIONARY:
		push_error("Balance file is not a JSON object")
		return false
	data = parsed
	weapons = data.get("weapons", {})
	zone_steps = data.get("zone", {}).get("steps", [])
	zone_target_scale = data.get("zone", {}).get("targetScale", [])
	perception = data.get("perception", {})
	squad = data.get("squad", {})
	storm = data.get("storm", {})
	match_config = data.get("match", {})
	return true


func weapon(id: String) -> Dictionary:
	return weapons.get(id, {})


func weapon_ids() -> Array:
	return weapons.keys()


func zone_timeline_seconds() -> float:
	var total := 0.0
	for step in zone_steps:
		total += float(step.get("wait", 0.0)) + float(step.get("shrink", 0.0))
	return total


## Damage per second a bot lands at a given range, used by the balance
## reports and the headless match test.
func effective_dps(weapon_id: String, hit_rate: float) -> float:
	var w: Dictionary = weapon(weapon_id)
	if w.is_empty():
		return 0.0
	return float(w.get("bodyDamage", 0.0)) * hit_rate
