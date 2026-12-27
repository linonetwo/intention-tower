use crate::models::commands::{CommandDef, CommandEffect, Precondition, TargetingMode};
use crate::models::mind_node::NodeType;
use crate::models::progress::LevelStatus;
use crate::models::world_state::WorldState;

pub fn cancel_pending(world: &mut WorldState, command: &str, actor: &str, target: Option<&str>) -> bool {
    let Some(index) = world.pending_commands.iter().position(|c| {
        c.command_id == command && c.actor_id == actor && c.target_id.as_deref() == target
    }) else {
        return false;
    };
    world.pending_commands.remove(index);
    true
}

/// Canonical DTO target: NoTarget ignores even invalid supplied targets.
pub fn normalized_target_id(targeting: TargetingMode, target_id: Option<&str>) -> Option<&str> {
    match targeting {
        TargetingMode::NoTarget => None,
        _ => target_id,
    }
}

/// Platform-independent command availability rules shared by Tauri and MCP.
pub fn check_precondition(
    precondition: &Precondition,
    actor_id: &str,
    target_id: Option<&str>,
    world: &WorldState,
) -> bool {
    match precondition {
        Precondition::GroupNotDismissed { group_id } => !world.dismissed_groups.contains_key(group_id),
        Precondition::ActorIs { character_ids } => character_ids.iter().any(|id| id == actor_id),
        Precondition::TargetIs { character_ids } => {
            target_id.is_some_and(|target| character_ids.iter().any(|id| id == target))
        }
        Precondition::TargetIsNotActor => target_id.is_some_and(|target| target != actor_id),
        Precondition::EnvHasItem { item_schema_id } => world.items.values().any(|item| {
            world.same_room(actor_id, &item.id)
                && (item.schema_type == *item_schema_id
                    || item.abstract_type.as_deref() == Some(item_schema_id.as_str()))
        }),
        Precondition::TargetHasNode { schema_id } => target_id
            .and_then(|id| world.characters.get(id))
            .is_some_and(|character| character.mind_graph.find_by_schema(schema_id).is_some()),
        Precondition::ObjectiveComplete { objective_id } => world.progress.objectives.iter()
            .any(|objective| objective.objective_id == *objective_id && objective.completed),
        Precondition::TargetNodeActive { schema_id } => target_id
            .and_then(|id| world.characters.get(id))
            .and_then(|character| character.mind_graph.find_by_schema(schema_id))
            .is_some_and(|node| node.active),
        Precondition::TargetNodeValue {
            schema_id,
            op,
            threshold,
        } => target_id
            .and_then(|id| world.characters.get(id))
            .and_then(|character| character.mind_graph.find_by_schema(schema_id))
            .is_some_and(|node| op.evaluate(node.value, *threshold)),
        Precondition::TargetActionSelected { schema_id } => target_id
            .and_then(|id| world.characters.get(id))
            .is_some_and(|character| {
                character.mind_graph.nodes.values().any(|node| {
                    node.schema_id == *schema_id
                        && node.node_type == NodeType::Action
                        && node.active
                        && node.attended
                        && node.action.as_ref().is_some_and(|action| action.selected)
                })
            }),
        Precondition::TargetActionExecuted { schema_id } => target_id
            .and_then(|id| world.characters.get(id))
            .is_some_and(|character| {
                // Feeding is processed on the next tick, when operant credit
                // accepts responses aged at most ten ticks. Selection and
                // activation may already have ended after the motor response.
                let graph = &character.mind_graph;
                let matches = |episode: &crate::models::mind_graph::ActionEpisode| {
                    episode.action_schema_id == *schema_id
                        && episode.rewarded_at.is_none()
                        && episode.reward_consumed_at.is_none()
                        && episode.executed_at <= world.tick
                        && world.tick - episode.executed_at < 10
                };
                let directed = graph.nodes.values().any(|node| node.schema_id == *schema_id
                    && node.action.as_ref().is_some_and(|action| action.need_directed));
                if directed {
                    graph.action_episodes.last().is_some_and(matches)
                } else {
                    graph.action_episodes.iter().any(matches)
                }
            }),
        Precondition::ActorResource {
            resource_schema_id,
            op,
            threshold,
        } => world.characters.get(actor_id).is_some_and(|character| {
            op.evaluate(
                character.mind_graph.resource_value(resource_schema_id),
                *threshold,
            )
        }),
        Precondition::IsVirtualContext { value } => {
            crate::layered_world::context(world, actor_id)
                .map(|(_, d)| d > 0)
                .unwrap_or(world.in_virtual_context)
                == *value
        }
    }
}

fn can_handle_tools(world: &WorldState, actor: &str) -> bool {
    world.progress.status == LevelStatus::InProgress
        && world.characters.contains_key(actor)
        && !world.scene.confined_characters.contains_key(actor)
}

// Only the actor role matters for pickup. A target or a transient experiment
// precondition must not be required just to put a tool in the inventory.
fn usable_tool(world: &WorldState, actor: &str, item: &str) -> bool {
    // Counted consumables also have an asset record. Do not take market
    // goods or reassign economic ownership through the inventory.
    !world.economy.markets.contains_key(item)
        && !world.economy.assets.get(item).is_some_and(|asset| asset.owner_id.is_some())
        && world.command_defs.iter().any(|cmd| {
            cmd.item_id.as_deref() == Some(item)
                && cmd.preconditions.iter().all(|p| match p {
                    Precondition::ActorIs { character_ids } => character_ids.iter().any(|id| id == actor),
                    _ => true,
                })
        })
}

pub fn take_item(world: &mut WorldState, actor: &str, item: &str) -> Result<(), String> {
    if !can_handle_tools(world, actor) || !usable_tool(world, actor, item)
        || !world.same_room(actor, item)
    {
        return Err("tool unavailable to this actor in this room".into());
    }
    let tool = world.items.get_mut(item).ok_or("unknown tool")?;
    if tool.quantity <= 0.0 {
        return Err("tool out of stock".into());
    }
    if tool.owner_id.is_some() {
        return Err("tool already owned".into());
    }
    tool.owner_id = Some(actor.to_owned());
    Ok(())
}

pub(crate) fn owns_tool(world: &WorldState, actor: &str, item: &str) -> bool {
    world.items.get(item).is_some_and(|it| it.quantity > 0.0 && it.owner_id.as_deref() == Some(actor))
        && usable_tool(world, actor, item)
}

pub fn equip_item(world: &mut WorldState, actor: &str, item: Option<&str>) -> Result<(), String> {
    if !can_handle_tools(world, actor) {
        return Err("actor cannot equip tools".into());
    }
    if let Some(item) = item {
        if !owns_tool(world, actor, item) {
            return Err("actor does not own this tool".into());
        }
        world.left_hand.insert(actor.to_owned(), item.to_owned());
    } else {
        world.left_hand.remove(actor);
    }
    Ok(())
}

pub fn command_available(
    command: &CommandDef,
    actor_id: &str,
    target_id: Option<&str>,
    world: &WorldState,
) -> bool {
    command.item_id.as_ref().is_none_or(|id| world.left_hand.get(actor_id) == Some(id))
        && queued_command_valid(command, actor_id, target_id, world)
}

// The authored command ID fixes the tool. Switching hands after enqueueing
// must not invalidate it, but ownership and recipients are still live checks.
pub(crate) fn queued_command_valid(
    command: &CommandDef,
    actor_id: &str,
    target_id: Option<&str>,
    world: &WorldState,
) -> bool {
    let target_id = normalized_target_id(command.targeting, target_id);
    if let Some(item) = &command.item_id {
        if !can_handle_tools(world, actor_id) || !owns_tool(world, actor_id, item)
            || command.effect_templates.iter().any(|effect| {
                crate::systems::command_system::effect_recipient(effect, target_id, actor_id)
                    .is_some_and(|id| !world.same_room(actor_id, id))
            })
        {
            return false;
        }
    }
    if world.progress.status != LevelStatus::InProgress || !world.characters.contains_key(actor_id)
    {
        return false;
    }
    if command.targeting == TargetingMode::RequiresTarget
        && !target_id.is_some_and(|id| world.characters.contains_key(id))
    {
        return false;
    }
    if target_id.is_some_and(|id| !world.characters.contains_key(id)) {
        return false;
    }
    let board_piece_effect = !command.effect_templates.is_empty() && command.effect_templates.iter()
        .all(|effect| matches!(effect, CommandEffect::EraseBoardPiece { .. }));
    if target_id.is_some_and(|id| !world.same_room(actor_id, id)) && !board_piece_effect {
        return false;
    }
    if command.effect_templates.iter().any(|effect|
        crate::systems::economy::market_command_check(world, actor_id, effect).is_err()
        || !crate::systems::refill::command_allowed(world, actor_id, target_id, effect)) {
        return false;
    }
    if command.effect_templates.iter().any(|e| matches!(e, CommandEffect::SetLampPlate { plate }
        if !crate::models::lamp_lab::can_fit(world, actor_id, *plate))) { return false; }
    if command.effect_templates.iter().any(|effect| {
        matches!(
            effect,
            CommandEffect::EnterLayer
                | CommandEffect::EraseBoardPiece { .. }
                | CommandEffect::ExitLayer
                | CommandEffect::ObserveLayer
                | CommandEffect::CompareLayers
                | CommandEffect::EarnLayerReward
                | CommandEffect::SatisfyLayerNeed
        )
    }) {
        use crate::systems::command_system::{apply_effect, EffectOutcome};
        let mut staged = world.clone();
        let command_dto = crate::models::commands::CommandDTO {
            command_id: command.command_id.clone(),
            actor_id: actor_id.into(),
            target_id: target_id.map(str::to_owned),
            effects: vec![],
        };
        let mut applied = false;
        for effect in &command.effect_templates {
            match apply_effect(&mut staged, &command_dto, effect) {
                EffectOutcome::Rejected(_) => return false,
                EffectOutcome::Applied
                    if !matches!(effect, CommandEffect::ConsumeResource { .. }) =>
                {
                    applied = true
                }
                _ => (),
            }
        }
        if !applied {
            return false;
        }
    }
    command.preconditions.iter().all(|precondition| {
        check_precondition(precondition, actor_id, target_id.or(Some(actor_id)), world)
    }) && action_credit_available(command, actor_id, target_id, world)
}

/// Effect-level availability also protects direct, stale and manipulated DTOs.
pub fn action_credit_available(
    command: &CommandDef,
    actor_id: &str,
    target_id: Option<&str>,
    world: &WorldState,
) -> bool {
    command.effect_templates.iter().all(|effect| {
        let CommandEffect::SpawnObservation {
            modality,
            signal_type,
            group_context,
            action_credit: Some(config),
            target_character_id,
            ..
        } = effect
        else {
            return true;
        };
        let recipient = match target_character_id.as_deref() {
            Some("__actor") => actor_id,
            Some("__target") | None => target_id.unwrap_or(actor_id),
            Some(id) => id,
        };
        *modality == crate::models::mind_node::Modality::Social
            && matches!(
                signal_type,
                Some(
                    crate::models::mind_node::SignalType::Approval
                        | crate::models::mind_node::SignalType::Belonging
                )
            )
            && group_context.as_deref() == Some(config.group_context.as_str())
            && world.characters.get(recipient).is_some_and(|character| {
                character
                    .mind_graph
                    .credit_episode(config, actor_id, world.tick)
                    .is_some()
            })
    })
}
