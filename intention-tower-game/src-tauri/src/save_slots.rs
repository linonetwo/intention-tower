#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct LayeredMigrationReceipt {
    pub level_id: String,
    pub migrated_at_tick: u64,
    pub legacy_in_virtual_context: bool,
    pub legacy_virtual_context_stack: Vec<String>,
    pub legacy_progress: crate::models::progress::LevelProgress,
    pub message_key: String,
}

/// Validate before using an untrusted snapshot's level ID in asset lookup paths.
pub fn validate_level_id(id: &str) -> Result<(), String> {
    if id.is_empty()
        || id.len() > 80
        || !id
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-' || b == b'_')
    {
        return Err("invalid saved level ID".into());
    }
    Ok(())
}

/// Both restore callers resolve authoring with their existing asset resolver.
/// No snapshot-controlled paths are opened by this shared transformation.
pub fn prepare_restored_world_with_authoring(
    saved: crate::models::world_state::WorldState,
    authored: Option<crate::models::world_state::WorldState>,
) -> Result<crate::models::world_state::WorldState, String> {
    let Some(mut fresh) = authored else {
        return prepare_restored_world(saved);
    };
    validate_level_id(&saved.level_id)?;
    if fresh.level_id != saved.level_id {
        return Err("saved level differs from authored lookup".into());
    }
    fn has_offered(c: &crate::models::progress::LevelCondition) -> bool {
        use crate::models::progress::LevelCondition;
        match c {
            LevelCondition::OfferedItemDecision { .. } => true,
            LevelCondition::All { conditions } | LevelCondition::Any { conditions } => conditions.iter().any(has_offered),
            _ => false,
        }
    }
    if fresh.progress.objectives.iter().any(|o| has_offered(&o.condition)) {
        // The former command-count objectives cannot establish a physical choice.
        // Never rewrite the slot or invent its missing action history.
        let authored_conditions: Vec<_> = fresh.progress.objectives.iter().map(|o| (&o.objective_id, &o.condition, o.required)).collect();
        let saved_conditions: Vec<_> = saved.progress.objectives.iter().map(|o| (&o.objective_id, &o.condition, o.required)).collect();
        if serde_json::to_value(&authored_conditions).ok() != serde_json::to_value(&saved_conditions).ok() {
            return Err("This save uses outdated objectives; please restart this level. The original save was not changed.".into());
        }
        for (id, character) in &fresh.characters {
            for (node_id, node) in &character.mind_graph.nodes {
                let Some(action) = node.action.as_ref() else { continue };
                if !matches!(action.physical_effect, Some(crate::models::mind_node::ActionPhysicalEffect::OfferedItem { .. })) { continue; }
                let saved_action = saved.characters.get(id).and_then(|c| c.mind_graph.nodes.get(node_id)).and_then(|n| n.action.as_ref());
                if saved_action.is_none_or(|a| serde_json::to_value((&a.physical_effect, &a.instruction_cue)).ok() != serde_json::to_value((&action.physical_effect, &action.instruction_cue)).ok()) {
                    return Err("This save uses outdated action wiring; please restart this level. The original save was not changed.".into());
                }
            }
        }
        fn supported(c: &crate::models::progress::LevelCondition, world: &crate::models::world_state::WorldState) -> bool {
            use crate::models::progress::LevelCondition;
            match c {
                LevelCondition::OfferedItemDecision { .. } => c.evaluate(world),
                LevelCondition::All { conditions } => conditions.iter().all(|c| supported(c, world)),
                LevelCondition::Any { conditions } => conditions.iter().any(|c| supported(c, world)),
                _ => true,
            }
        }
        if saved.progress.objectives.iter().any(|o| has_offered(&o.condition) && (o.completed || (saved.progress.status == crate::models::progress::LevelStatus::Won && o.required)) && !supported(&o.condition, &saved)) {
            return Err("This save lacks evidence for its completed objectives; please restart this level. The original save was not changed.".into());
        }
    }
    if fresh.scene.layered_world.is_none() || saved.scene.layered_world.is_some() {
        return prepare_restored_world(saved);
    }
    saved.scene.validate()?;
    if !saved.layered_world.is_empty() || saved.layered_world_migration.is_some() {
        return Err("legacy snapshot contains unexpected layered evidence".into());
    }
    if saved.character_rooms.iter().any(|(id, room)| {
        !saved.characters.contains_key(id)
            || !(saved.scene.rooms.is_empty() && room == "main"
                || saved.scene.rooms.iter().any(|r| &r.id == room))
    }) || saved.item_rooms.iter().any(|(id, room)| {
        !saved.items.contains_key(id)
            || !(saved.scene.rooms.is_empty() && room == "main"
                || saved.scene.rooms.iter().any(|r| &r.id == room))
    }) || saved
        .virtual_context_stack
        .iter()
        .any(|id| id.trim().is_empty())
    {
        return Err("legacy snapshot has invalid entity-room or stack references".into());
    }
    if saved.characters.values().any(|c| {
        !c.position.x.is_finite()
            || !c.position.y.is_finite()
            || c.mind_graph.nodes.values().any(|n| {
                n.created_at > saved.tick || !n.value.is_finite() || !n.strength.is_finite()
            })
    }) || saved
        .progress
        .completed_at_tick
        .is_some_and(|t| t > saved.tick)
        || saved
            .progress
            .objectives
            .iter()
            .any(|o| o.completed_at_tick.is_some_and(|t| t > saved.tick))
    {
        return Err("legacy snapshot has invalid positions or timestamps".into());
    }
    let receipt = LayeredMigrationReceipt {
        level_id: saved.level_id.clone(),
        migrated_at_tick: saved.tick,
        legacy_in_virtual_context: saved.in_virtual_context,
        legacy_virtual_context_stack: saved.virtual_context_stack.clone(),
        legacy_progress: saved.progress.clone(),
        message_key: "layer.migration.legacy-reset".into(),
    };
    let config = fresh.scene.layered_world.as_ref().unwrap();
    if config
        .actor_ids
        .iter()
        .any(|id| !saved.characters.contains_key(id))
    {
        return Err("legacy snapshot is missing a configured actor".into());
    }
    for (id, character) in &mut fresh.characters {
        if let Some(old) = saved.characters.get(id) {
            let authored_mind = character.mind_graph.clone();
            character.mind_graph = old.mind_graph.clone();
            for (node_id, node) in authored_mind.nodes {
                if character
                    .mind_graph
                    .nodes
                    .values()
                    .any(|n| n.schema_id == node.schema_id)
                {
                    continue;
                }
                if character.mind_graph.nodes.contains_key(&node_id) {
                    return Err("legacy mind collides with required authored node".into());
                }
                character.mind_graph.nodes.insert(node_id, node);
            }
        }
    }
    fresh.tick = saved.tick;
    fresh.seed = saved.seed;
    fresh.paused = saved.paused;
    fresh.time_speed = saved.time_speed;
    fresh.event_log = saved.event_log;
    fresh.pending_commands.clear();
    fresh.pending_events.clear();
    for state in fresh.layered_world.values_mut() {
        state.legacy_in_virtual_context = receipt.legacy_in_virtual_context;
        state.legacy_virtual_context_stack = receipt.legacy_virtual_context_stack.clone();
    }
    if let Some(actor) = fresh.default_actor_id.as_ref() {
        fresh
            .event_log
            .push(crate::models::events::WorldEvent::LayeredWorldChanged {
                actor_id: actor.clone(),
                context_id: config.contexts[0].id.clone(),
                depth: 0,
                kind: "migrated".into(),
                fact: Some(serde_json::to_value(&receipt).map_err(|e| e.to_string())?),
            });
    }
    fresh.layered_world_migration = Some(receipt);
    prepare_restored_world(fresh)
}

/// Shared desktop/MCP restore boundary. Missing optional legacy memory state
/// can observe the actor's current room, but never invents historical receipts.
/// This checks structural consistency, not authenticity against whole-save editing.
pub fn prepare_restored_world(
    mut world: crate::models::world_state::WorldState,
) -> Result<crate::models::world_state::WorldState, String> {
    world.scene.validate()?;
    if let Some(receipt) = &world.layered_world_migration {
        if world.scene.layered_world.is_none()
            || receipt.level_id != world.level_id
            || receipt.migrated_at_tick > world.tick
            || receipt.message_key != "layer.migration.legacy-reset"
            || receipt
                .legacy_progress
                .completed_at_tick
                .is_some_and(|t| t > receipt.migrated_at_tick)
            || receipt.legacy_progress.objectives.iter().any(|o| {
                o.completed_at_tick
                    .is_some_and(|t| t > receipt.migrated_at_tick)
            })
        {
            return Err("invalid layered migration receipt".into());
        }
    }
    crate::layered_world::validate_world(&world)?;
    crate::models::scene::normalize_positions(&mut world);
    crate::room_memory::validate_world(&world)?;
    crate::layered_world::initialize(&mut world);
    crate::layered_world::validate_world(&world)?;
    crate::room_memory::initialize(&mut world);
    crate::room_memory::validate_world(&world)?;
    Ok(world)
}

/// Validate a user-visible save slot before it is used as a filesystem name.
/// The same grammar is mirrored by the browser adapter for platform parity.
pub fn validate_save_slot(slot: &str) -> Result<(), String> {
    if slot.is_empty() || slot.len() > 64 {
        return Err("save slot must contain 1 to 64 characters".to_owned());
    }
    if !slot
        .chars()
        .all(|character| character.is_ascii_alphanumeric() || matches!(character, '-' | '_'))
    {
        return Err("save slot may only contain letters, numbers, '-' and '_'".to_owned());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::validate_save_slot;

    #[test]
    fn offered_item_save_rejects_legacy_and_preserves_historical_decision() {
        use crate::models::mind_graph::{ActionEpisode, ActionPhysicalOutcome, ActionStimulus};
        use crate::models::mind_node::OfferedItemDecision;
        let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../assets/levels/water-is-poison");
        let authored = crate::level_loader::load_level_from_path(&path).unwrap();
        let mut legacy = authored.clone();
        legacy.progress.objectives[1].condition = crate::models::progress::LevelCondition::CommandUsed { command_id: "offer-water".into(), min_count: 1, distinct_targets: 0 };
        legacy.progress.status = crate::models::progress::LevelStatus::Won;
        assert!(super::prepare_restored_world_with_authoring(legacy, Some(authored.clone())).unwrap_err().contains("restart"));
        let mut saved = authored.clone();
        saved.progress.objectives[1].completed = true;
        assert!(super::prepare_restored_world_with_authoring(saved.clone(), Some(authored.clone())).unwrap_err().contains("evidence"));
        let episode = ActionEpisode {
            social_reward_expectation: None,
            stimulus: Some(ActionStimulus { observation_instance_id: "offer".into(), observation_schema_id: "it:concept/see-water".into(), emitter_id: Some("hines".into()), group_context: None, presented_at: 0, presentation_count: 1 }),
            physical_outcome: Some(ActionPhysicalOutcome::OfferedItem { decision: OfferedItemDecision::Decline, item_id: "water".into(), need_schema_id: "it:concept/thirst".into(), quantity_before: 1.0, quantity_after: 1.0, need_before: 0.8, need_after: 0.8 }),
            action_id: "decline".into(), action_schema_id: "decline".into(), executed_at: 0, contexts: vec![], autonomous: true, reward_consumed_at: None, social_reward_delivered_at: None, reinforcement_dopamine_spent: 0.0, rewarded_at: None,
        };
        saved.characters.get_mut("subject").unwrap().mind_graph.action_episodes.push(episode);
        let json = serde_json::to_string(&saved).unwrap();
        let restored = super::prepare_restored_world_with_authoring(serde_json::from_str(&json).unwrap(), Some(authored)).unwrap();
        assert!(restored.progress.objectives[1].completed);
        assert_eq!(restored.characters["subject"].mind_graph.action_episodes.len(), 1);
    }

    #[test]
    fn rejects_path_traversal_and_accepts_portable_names() {
        assert!(validate_save_slot("pavlov-tick42").is_ok());
        assert!(validate_save_slot("slot_01").is_ok());
        assert!(validate_save_slot("../escape").is_err());
        assert!(validate_save_slot("a/b").is_err());
        assert!(validate_save_slot("").is_err());
    }
}
