use intention_tower_game_lib::command_rules::{equip_item, take_item};
use intention_tower_game_lib::models::world_state::WorldState;

pub fn equip(world: &mut WorldState, actor: &str, command: &str) {
    let Some(item) = world.command_defs.iter().find(|def| def.command_id == command)
        .and_then(|def| def.item_id.clone()) else { return };
    if world.items[&item].owner_id.is_none() {
        take_item(world, actor, &item).unwrap();
    }
    equip_item(world, actor, Some(&item)).unwrap();
}
