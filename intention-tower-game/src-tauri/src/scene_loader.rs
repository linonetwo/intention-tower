use crate::{
    level_loader::LoadError,
    models::{scene, world_state::WorldState},
};

pub fn load_scene(
    world: &mut WorldState,
    definition: Option<scene::SceneDefinition>,
) -> Result<(), LoadError> {
    if let Some(definition) = definition {
        world.scene = definition;
    } else {
        let max_x = world
            .characters
            .values()
            .map(|c| c.position.x)
            .chain(world.items.values().map(|i| i.position.x))
            .filter(|x| x.is_finite())
            .fold(800.0, f64::max);
        world.scene.platforms[0].x_max = max_x.max(800.0);
    }
    world.scene.validate().map_err(LoadError::NotFound)?;
    for id in world.scene.confined_characters.keys() {
        if !world.characters.contains_key(id) {
            return Err(LoadError::NotFound(format!("confined character '{id}' missing")));
        }
    }
    if world
        .scene
        .non_blocking_characters
        .iter()
        .any(|id| !world.characters.contains_key(id))
    {
        return Err(LoadError::NotFound("non-blocking character missing".into()));
    }
    scene::normalize_positions(world);
    for dest in world.characters.values().flat_map(|c| c.mind_graph.nodes.values())
        .filter_map(|n| n.action.as_ref()?.at_item.as_ref()) {
        if !crate::movement::floor_under_item(world, &dest.item_id).is_some_and(|floor|
            (floor.x_min..=floor.x_max).contains(&(world.items[&dest.item_id].position.x + dest.offset_x))) {
            return Err(LoadError::InvalidAction(format!("atItem '{}' requires a marker and offset on its floor", dest.item_id)));
        }
    }
    scene::resolve_spawn_overlaps(world);
    crate::room_memory::validate_world(world).map_err(LoadError::NotFound)?;
    crate::room_memory::initialize(world);
    crate::layered_world::validate_world(world).map_err(LoadError::NotFound)?;
    crate::layered_world::initialize(world);
    crate::layered_world::validate_world(world).map_err(LoadError::NotFound)?;
    Ok(())
}
