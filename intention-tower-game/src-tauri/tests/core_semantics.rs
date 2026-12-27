use std::path::PathBuf;

mod support;

use intention_tower_game_lib::level_loader::load_level_from_path;
use intention_tower_game_lib::models::commands::{CommandDTO, CommandEffect};
use intention_tower_game_lib::models::events::WorldEvent;
use intention_tower_game_lib::movement::move_character;
use intention_tower_game_lib::systems::action_selection::ActionSelectionSystem;
use intention_tower_game_lib::systems::attention_allocation::AttentionAllocationSystem;
use intention_tower_game_lib::systems::belief_conflict::BeliefConflictSystem;
use intention_tower_game_lib::systems::command_system::CommandSystem;
use intention_tower_game_lib::systems::economy::EconomySystem;
use intention_tower_game_lib::systems::meme_emergence::MemeEmergenceSystem;
use intention_tower_game_lib::systems::perception::PerceptionSystem;
use intention_tower_game_lib::systems::social_dynamics::SocialDynamicsSystem;
use intention_tower_game_lib::systems::System;

fn level_dir(level_id: &str) -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .expect("src-tauri has an app parent")
        .join("assets/levels")
        .join(level_id)
}

#[path = "support/tools.rs"]
mod tools;

fn command(
    world: &intention_tower_game_lib::models::world_state::WorldState,
    id: &str,
) -> CommandDTO {
    let definition = world
        .command_defs
        .iter()
        .find(|definition| definition.command_id == id)
        .unwrap_or_else(|| panic!("missing command {id}"));
    CommandDTO {
        command_id: id.to_owned(),
        actor_id: world
            .default_actor_id
            .clone()
            .expect("test level needs a default actor"),
        target_id: world.default_target_id.clone(),
        effects: definition.effect_templates.clone(),
    }
}

#[test]
fn self_drink_regurgitation_requires_historical_conflict_and_cannot_reuse_water() {
    use intention_tower_game_lib::models::mind_graph::ActionPhysicalOutcome;
    use intention_tower_game_lib::systems::runner::SimulationRunner;
    let runner = SimulationRunner::new();
    let step_command = |world: &mut intention_tower_game_lib::models::world_state::WorldState, id: &str| {
        tools::equip(world, "hines", id);
        let mut cmd = command(world, id); cmd.target_id = None;
        world.pending_commands.push(cmd); runner.tick(world, 0.5);
    };
    let mut world = load_level_from_path(&level_dir("water-is-poison")).unwrap();
    step_command(&mut world, "self-mind-stamp");
    step_command(&mut world, "self-drink-water");
    for _ in 0..3 { if world.items["hines-water"].quantity == 0.0 { break; } runner.tick(&mut world, 0.5); }
    let drink = world.characters["hines"].mind_graph.action_episodes.iter().find(|e| e.action_schema_id == "it:concept/self-drink").expect("actual self drink").clone();
    assert_eq!(world.items["hines-water"].quantity, 0.0);
    assert!(world.characters["hines"].mind_graph.regurgitation_source("hines-vomit").is_some());
    let mut saturated = world.clone();
    saturated.characters.get_mut("hines").unwrap().mind_graph.nodes.values_mut().find(|n| n.schema_id == "it:concept/thirst").unwrap().value = 1.0;
    assert!(saturated.characters["hines"].mind_graph.regurgitation_source("hines-vomit").is_none());
    runner.tick(&mut saturated, 0.5);
    assert_eq!(saturated.progress.status, intention_tower_game_lib::models::progress::LevelStatus::Lost);
    assert!(!world.characters["hines"].mind_graph.action_episodes.iter().any(|e| matches!(e.physical_outcome, Some(ActionPhysicalOutcome::Regurgitated { .. }))));
    for _ in 0..3 { runner.tick(&mut world, 0.5); }
    let graph = &world.characters["hines"].mind_graph;
    let vomit = graph.action_episodes.iter().find(|e| matches!(e.physical_outcome, Some(ActionPhysicalOutcome::Regurgitated { .. }))).expect("later physical regurgitation");
    assert!(vomit.executed_at > drink.executed_at);
    assert!(graph.regurgitation_source("hines-vomit").is_none());
    for _ in 0..3 { runner.tick(&mut world, 0.5); }
    assert_eq!(world.items["hines-water"].quantity, 0.0);
    assert_eq!(world.characters["hines"].mind_graph.action_episodes.iter().filter(|e| matches!(e.physical_outcome, Some(ActionPhysicalOutcome::Regurgitated { .. }))).count(), 1);
    let mut control = load_level_from_path(&level_dir("water-is-poison")).unwrap();
    step_command(&mut control, "self-drink-water");
    for _ in 0..3 { if control.items["hines-water"].quantity == 0.0 { break; } runner.tick(&mut control, 0.5); }
    assert_eq!(control.items["hines-water"].quantity, 0.0);
    // A later stamp must not rewrite the drink's absent historical fear.
    control.progress.status = intention_tower_game_lib::models::progress::LevelStatus::InProgress;
    step_command(&mut control, "self-mind-stamp");
    assert!(control.characters["hines"].mind_graph.regurgitation_source("hines-vomit").is_none());
}

#[test]
fn bread_choices_use_real_offer_receipts_and_only_eating_relivers_hunger() {
    use intention_tower_game_lib::models::mind_graph::ActionPhysicalOutcome;
    use intention_tower_game_lib::models::mind_node::OfferedItemDecision;
    use intention_tower_game_lib::systems::runner::SimulationRunner;
    let runner = SimulationRunner::new();
    let act = |world: &mut intention_tower_game_lib::models::world_state::WorldState, id: &str| {
        tools::equip(world, "hines", id);
        world.pending_commands.push(command(world, id));
        runner.tick(world, 0.5); runner.tick(world, 0.5);
    };
    let mut baseline = load_level_from_path(&level_dir("water-is-poison")).unwrap();
    act(&mut baseline, "offer-wet-bread");
    assert_eq!(baseline.items["wet-bread"].quantity, 0.0);
    let mut world = load_level_from_path(&level_dir("water-is-poison")).unwrap();
    act(&mut world, "activate-mind-stamp");
    act(&mut world, "offer-wet-bread");
    assert_eq!(world.items["wet-bread"].quantity, 1.0);
    assert!(world.characters["subject"].mind_graph.action_episodes.iter().any(|e| matches!(&e.physical_outcome, Some(ActionPhysicalOutcome::OfferedItem { decision: OfferedItemDecision::Decline, item_id, .. }) if item_id == "wet-bread")));
    act(&mut world, "dry-bread");
    assert_eq!(world.items["dry-food"].quantity, 1.0);
    assert!(!world.characters["subject"].mind_graph.action_episodes.iter().any(|e| matches!(&e.physical_outcome, Some(ActionPhysicalOutcome::OfferedItem { decision: OfferedItemDecision::Consume, item_id, .. }) if item_id == "dry-food")));
    act(&mut world, "offer-dry-food");
    assert_eq!(world.items["dry-food"].quantity, 0.0);
    assert!(world.characters["subject"].mind_graph.action_episodes.iter().any(|e| matches!(&e.physical_outcome, Some(ActionPhysicalOutcome::OfferedItem { decision: OfferedItemDecision::Consume, item_id, need_before, need_after, .. }) if item_id == "dry-food" && need_after < need_before)));
}

#[test]
fn bread_conversion_is_physical_once_and_early_conversion_loses_evidence() {
    use intention_tower_game_lib::models::progress::LevelStatus;
    use intention_tower_game_lib::systems::runner::SimulationRunner;
    let runner = SimulationRunner::new();
    let mut world = load_level_from_path(&level_dir("water-is-poison")).unwrap();
    world.pending_commands.push(command(&world, "dry-bread"));
    runner.tick(&mut world, 0.5);
    assert_eq!(world.items["wet-bread"].quantity, 0.0);
    assert_eq!(world.items["dry-food"].quantity, 1.0);
    assert_eq!(world.progress.status, LevelStatus::Lost);
    assert!(world.characters["subject"].mind_graph.action_episodes.is_empty());
    // Inspect the command in isolation after its rule-driven terminal failure:
    // no second portion can be generated from the already spent source.
    world.progress.status = LevelStatus::InProgress;
    world.progress.failure_rules.clear();
    world.pending_commands.push(command(&world, "dry-bread"));
    runner.tick(&mut world, 0.5);
    assert_eq!(world.items["wet-bread"].quantity, 0.0);
    assert_eq!(world.items["dry-food"].quantity, 1.0);
    assert!(world.event_log.iter().any(|event| matches!(event, WorldEvent::CommandRejected { command_id, reason, .. } if command_id == "dry-bread" && reason == "insufficient_item_quantity")));
}

#[test]
fn water_exhaustion_loses_unfinished_water_experiment_but_keeps_bread_experiment_playable() {
    use intention_tower_game_lib::models::progress::LevelStatus;
    use intention_tower_game_lib::systems::runner::SimulationRunner;
    let runner = SimulationRunner::new();
    let act = |world: &mut intention_tower_game_lib::models::world_state::WorldState, id: &str| {
        tools::equip(world, "hines", id);
        world.pending_commands.push(command(world, id));
        runner.tick(world, 0.5);
        runner.tick(world, 0.5);
    };
    let mut unfinished = load_level_from_path(&level_dir("water-is-poison")).unwrap();
    unfinished.items.get_mut("water").unwrap().quantity = 1.0;
    act(&mut unfinished, "offer-water");
    assert_eq!(unfinished.items["water"].quantity, 0.0);
    assert_eq!(unfinished.progress.status, LevelStatus::Lost);
    assert_eq!(
        unfinished.progress.outcome_label.as_deref(),
        Some("level.water-is-poison.failure.water-exhausted")
    );

    let mut complete = load_level_from_path(&level_dir("water-is-poison")).unwrap();
    complete.items.get_mut("water").unwrap().quantity = 1.0;
    act(&mut complete, "activate-mind-stamp");
    act(&mut complete, "offer-water");
    assert_eq!(complete.items["water"].quantity, 1.0);
    for _ in 0..7 {
        act(&mut complete, "attempt-rational-persuasion");
    }
    act(&mut complete, "offer-water");
    assert_eq!(complete.items["water"].quantity, 0.0);
    assert_eq!(complete.progress.status, LevelStatus::InProgress);
    intention_tower_game_lib::systems::level_progress::LevelProgressSystem.run(&mut complete, 0.0);
    assert_eq!(complete.progress.status, LevelStatus::InProgress);
}

#[test]
fn offered_water_settles_once_and_cannot_consume_without_need_or_stock() {
    use intention_tower_game_lib::models::mind_graph::ActionPhysicalOutcome;
    use intention_tower_game_lib::models::mind_node::OfferedItemDecision;
    use intention_tower_game_lib::systems::action_execution::ActionExecutionSystem;
    let mut world = load_level_from_path(&level_dir("water-is-poison")).unwrap();
    let quantity = world.items["water"].quantity;
    tools::equip(&mut world, "hines", "offer-water");
    world.pending_commands.push(command(&world, "offer-water"));
    CommandSystem.run(&mut world, 0.0);
    ActionSelectionSystem.run(&mut world, 0.0);
    ActionExecutionSystem.run(&mut world, 0.0);
    assert_eq!(world.items["water"].quantity, quantity - 1.0);
    let graph = &world.characters["subject"].mind_graph;
    assert_eq!(graph.nodes["subj-thirst"].value, 0.0);
    assert!(matches!(
        graph.action_episodes.last().unwrap().physical_outcome,
        Some(ActionPhysicalOutcome::OfferedItem {
            decision: OfferedItemDecision::Consume,
            ..
        })
    ));
    assert!(graph.action_stimulus("subj-drink", world.tick).is_none());
    assert!(graph
        .action_stimulus("subj-refuse-water", world.tick)
        .is_none());
    world.pending_events.clear();
    ActionSelectionSystem.run(&mut world, 0.0);
    ActionExecutionSystem.run(&mut world, 0.0);
    assert_eq!(
        world.characters["subject"].mind_graph.action_episodes.len(),
        1
    );

    // A new presentation with zero thirst can be declined, but not consumed.
    world.tick += 1;
    world.pending_commands.push(command(&world, "offer-water"));
    CommandSystem.run(&mut world, 0.0);
    ActionSelectionSystem.run(&mut world, 0.0);
    ActionExecutionSystem.run(&mut world, 0.0);
    assert_eq!(world.items["water"].quantity, quantity - 1.0);
    assert!(matches!(
        world.characters["subject"]
            .mind_graph
            .action_episodes
            .last()
            .unwrap()
            .physical_outcome,
        Some(ActionPhysicalOutcome::OfferedItem {
            decision: OfferedItemDecision::Decline,
            need_before: 0.0,
            need_after: 0.0,
            ..
        })
    ));

    world.tick += 1;
    world.items.get_mut("water").unwrap().quantity = 0.0;
    world
        .characters
        .get_mut("subject")
        .unwrap()
        .mind_graph
        .nodes
        .get_mut("subj-thirst")
        .unwrap()
        .value = 0.7;
    world.pending_events.clear();
    world.pending_commands.push(command(&world, "offer-water"));
    CommandSystem.run(&mut world, 0.0);
    ActionSelectionSystem.run(&mut world, 0.0);
    ActionExecutionSystem.run(&mut world, 0.0);
    assert_eq!(world.items["water"].quantity, 0.0);
    assert_eq!(
        world.characters["subject"].mind_graph.nodes["subj-thirst"].value,
        0.7
    );
    assert_eq!(
        world.characters["subject"].mind_graph.action_episodes.len(),
        2
    );
}

#[test]
fn virtual_context_is_nested_and_stamps_observation_layer() {
    let mut world = load_level_from_path(&level_dir("cyber-dream")).expect("load cyber-dream");
    // Legacy worlds retain their global flag semantics; opt-in layered worlds
    // have separate terminal/proximity and actor-local tests.
    world.scene.layered_world = None;
    world.layered_world.clear();
    for definition in &mut world.command_defs {
        if definition.command_id == "enter-vr" {
            definition.effect_templates = vec![CommandEffect::SetVirtualContext { value: true }];
        }
        if definition.command_id == "exit-vr" {
            definition.effect_templates = vec![CommandEffect::SetVirtualContext { value: false }];
        }
    }
    let system = CommandSystem;

    let enter = command(&world, "enter-vr");
    world.pending_commands.push(enter.clone());
    system.run(&mut world, 0.0);
    world.pending_commands.push(enter);
    system.run(&mut world, 0.0);

    assert!(world.in_virtual_context);
    assert_eq!(world.virtual_context_stack.len(), 2);

    world.pending_events.push(WorldEvent::SoundEmitted {
        source_entity_id: "player".to_owned(),
        about: "it:concept/virtual-signal".to_owned(),
        modality: "Auditory".to_owned(),
    });
    PerceptionSystem.run(&mut world, 0.0);
    let perceived = world.characters["player"]
        .mind_graph
        .find_by_schema("it:concept/virtual-signal")
        .expect("event perception inside virtual context");
    assert!(perceived.is_virtual);
    assert_eq!(perceived.reality_layer, 2);

    let exit = command(&world, "exit-vr");
    world.pending_commands.push(exit.clone());
    system.run(&mut world, 0.0);
    assert!(world.in_virtual_context);
    assert_eq!(world.virtual_context_stack.len(), 1);

    world.pending_commands.push(exit);
    system.run(&mut world, 0.0);
    assert!(!world.in_virtual_context);
    assert!(world.virtual_context_stack.is_empty());
    assert!(world.pending_events.iter().any(|event| matches!(
        event,
        WorldEvent::VirtualContextChanged {
            value: false,
            depth: 0
        }
    )));
}

#[test]
fn attention_loss_is_recoverable_and_does_not_deactivate_nodes() {
    let mut world = load_level_from_path(&level_dir("pavlov")).expect("load pavlov");
    let dog = world.characters.get_mut("dog").expect("dog");
    for node in dog.mind_graph.nodes.values_mut() {
        if !node.is_resource() {
            node.active = node.instance_id == "dog-hunger";
            node.attended = true;
        }
    }
    dog.mind_graph
        .find_by_schema_mut("it:concept/attention")
        .expect("attention")
        .value = 0.0;

    AttentionAllocationSystem.run(&mut world, 0.0);
    let hunger = &world.characters["dog"].mind_graph.nodes["dog-hunger"];
    assert!(hunger.active, "attention must not alter lifecycle");
    assert!(!hunger.attended);

    world
        .characters
        .get_mut("dog")
        .expect("dog")
        .mind_graph
        .find_by_schema_mut("it:concept/attention")
        .expect("attention")
        .value = 1.0;
    AttentionAllocationSystem.run(&mut world, 0.0);
    let hunger = &world.characters["dog"].mind_graph.nodes["dog-hunger"];
    assert!(hunger.active);
    assert!(
        hunger.attended,
        "replenished attention must restore processing"
    );
}

#[test]
fn action_competition_can_choose_a_different_winner_next_tick() {
    let mut world =
        load_level_from_path(&level_dir("antimeme-division")).expect("load antimeme level");
    let agent = world
        .characters
        .get_mut("antimeme-agent")
        .expect("antimeme agent");
    for node in agent.mind_graph.nodes.values_mut() {
        if node.action.is_some() {
            node.active = true;
            node.attended = true;
        }
    }

    ActionSelectionSystem.run(&mut world, 0.0);
    assert!(
        world.characters["antimeme-agent"].mind_graph.nodes["agent-investigate"]
            .action
            .as_ref()
            .expect("action")
            .selected
    );

    let agent = world.characters.get_mut("antimeme-agent").expect("agent");
    agent
        .mind_graph
        .nodes
        .get_mut("agent-investigate")
        .expect("investigate")
        .strength = 0.1;
    agent
        .mind_graph
        .nodes
        .get_mut("agent-remember-location")
        .expect("remember")
        .strength = 0.9;
    ActionSelectionSystem.run(&mut world, 0.0);

    let graph = &world.characters["antimeme-agent"].mind_graph;
    assert!(graph.nodes["agent-investigate"].active);
    assert!(graph.nodes["agent-remember-location"].active);
    assert!(
        !graph.nodes["agent-investigate"]
            .action
            .as_ref()
            .expect("action")
            .selected
    );
    assert!(
        graph.nodes["agent-remember-location"]
            .action
            .as_ref()
            .expect("action")
            .selected
    );
}

#[test]
fn thought_seal_resists_deletion() {
    let mut world =
        load_level_from_path(&level_dir("water-is-poison")).expect("load water-is-poison");
    let system = CommandSystem;

    world
        .pending_commands
        .push(command(&world, "activate-mind-stamp"));
    system.run(&mut world, 0.0);
    world.pending_events.clear();

    support::queue_fixture_command(
        &mut world,
        CommandDTO {
            command_id: "erase-thought-seal".to_owned(),
            actor_id: "hines".to_owned(),
            target_id: Some("subject".to_owned()),
            effects: vec![CommandEffect::DeleteNode {
                schema_id: "it:concept/water-is-poison".to_owned(),
                target_character_id: Some("__target".to_owned()),
            }],
        },
    );
    system.run(&mut world, 0.0);

    let node = world.characters["subject"]
        .mind_graph
        .find_by_schema("it:concept/water-is-poison")
        .expect("thought seal must remain installed");
    assert_eq!(node.meme.as_ref().expect("meme data").resilience, 0.98);
    assert!(world.pending_events.iter().any(|event| matches!(
        event,
        WorldEvent::NodeDeletionResisted {
            character_id,
            remaining_resilience,
            ..
        } if character_id == "subject" && (*remaining_resilience - 0.98).abs() < f64::EPSILON
    )));
}

#[test]
fn weaken_edge_always_reduces_weight_even_with_legacy_negative_delta() {
    let mut world = load_level_from_path(&level_dir("hive-self")).expect("load hive-self");
    let system = CommandSystem;
    let mut weaken = command(&world, "inject-distrust");
    weaken.target_id = Some("clone-b".to_owned());

    let before = world.characters["clone-b"].mind_graph.edges["trust-to-cooperate"].weight;
    world.pending_commands.push(weaken);
    system.run(&mut world, 0.0);
    let after = world.characters["clone-b"].mind_graph.edges["trust-to-cooperate"].weight;

    assert!(after < before);
    assert!((after - 0.3).abs() < f64::EPSILON);
}

#[test]
fn movement_is_authoritative_rate_limited_and_bounded() {
    let mut world = load_level_from_path(&level_dir("cyber-dream")).expect("load cyber-dream");
    let before = world.characters["player"].position.clone();
    let event = move_character(&mut world, "player", 1000.0, 0.0).expect("move player");
    let after = &world.characters["player"].position;
    assert!((after.x - before.x - 40.0).abs() < f64::EPSILON);
    assert!(matches!(event, WorldEvent::CharacterMoved { .. }));

    let before_vertical = world.characters["player"].position.clone();
    let error = move_character(&mut world, "player", 0.0, 30.0)
        .expect_err("free vertical movement must require a connector");
    assert!(error.contains("stairs or ladder connector"));
    assert_eq!(world.characters["player"].position.x, before_vertical.x);
    assert_eq!(world.characters["player"].position.y, before_vertical.y);

    let ground = world.scene.platforms[1].clone();
    world
        .character_rooms
        .insert("player".into(), "reality-garden".into());
    let player = world.characters.get_mut("player").expect("player");
    player.position.x = ground.x_max - 5.0;
    player.position.y = ground.y;
    move_character(&mut world, "player", 30.0, 0.0).expect("bounded horizontal move");
    let after = &world.characters["player"].position;
    assert_eq!(after.x, ground.x_max);
    assert_eq!(after.y, ground.y);
}

#[test]
fn identity_memes_form_a_cross_character_social_group() {
    let mut world = load_level_from_path(&level_dir("the-wave")).expect("load the-wave");
    tools::equip(&mut world, "teacher-wenger", "introduce-uniform");
    for target in ["tim", "student-a", "student-b"] {
        let mut introduce = command(&world, "introduce-uniform");
        introduce.target_id = Some(target.to_owned());
        world.pending_commands.push(introduce);
        CommandSystem.run(&mut world, 0.0);
    }

    SocialDynamicsSystem.run(&mut world, 1.0);
    let group = world.social_groups.get("the-wave").expect("the-wave group");
    assert_eq!(group.members, ["student-a", "student-b", "tim"]);
    assert!(group.cohesion > 0.5);
    assert!(world.pending_events.iter().any(|event| matches!(
        event,
        WorldEvent::SocialGroupUpdated {
            group_id,
            member_count: 3,
            ..
        } if group_id == "the-wave"
    )));
}

#[test]
fn repeated_public_behavior_crystallizes_into_an_emergent_meme() {
    let mut world = load_level_from_path(&level_dir("pavlov")).expect("load pavlov");
    for tick in 1..=3 {
        world.tick = tick;
        world.pending_events = vec![WorldEvent::SoundEmitted {
            source_entity_id: "pavlov".to_owned(),
            about: "it:concept/public-ritual".to_owned(),
            modality: "Social".to_owned(),
        }];
        PerceptionSystem.run(&mut world, 0.0);
        world.pending_events.clear();
    }

    MemeEmergenceSystem.run(&mut world, 0.0);
    let percept = world.characters["dog"]
        .mind_graph
        .find_by_schema("it:concept/public-ritual")
        .expect("persistent public percept");
    assert_eq!(percept.observation.as_ref().unwrap().presentation_count, 3);
    let emergent = world.characters["dog"]
        .mind_graph
        .find_by_schema("it:emergent/it_concept_public_ritual")
        .expect("emergent meme");
    assert_eq!(
        emergent.node_type,
        intention_tower_game_lib::models::mind_node::NodeType::Meme
    );
    assert_eq!(
        emergent.meme.as_ref().expect("meme data").spread_vector,
        Some(intention_tower_game_lib::models::mind_node::SpreadVector::Language)
    );
}

#[test]
fn one_public_presentation_and_passive_ticks_do_not_fabricate_an_emergent_meme() {
    let mut world = load_level_from_path(&level_dir("pavlov")).expect("load pavlov");
    world.tick = 1;
    world.pending_events = vec![WorldEvent::SoundEmitted {
        source_entity_id: "pavlov".to_owned(),
        about: "it:concept/public-ritual".to_owned(),
        modality: "Social".to_owned(),
    }];
    // Reprocessing/duplicate sensory events in the same tick are one exposure.
    PerceptionSystem.run(&mut world, 0.0);
    PerceptionSystem.run(&mut world, 0.0);
    world.pending_events.clear();
    for tick in 2..=30 {
        world.tick = tick;
        MemeEmergenceSystem.run(&mut world, 0.0);
    }
    let graph = &world.characters["dog"].mind_graph;
    assert_eq!(
        graph
            .find_by_schema("it:concept/public-ritual")
            .unwrap()
            .observation
            .as_ref()
            .unwrap()
            .presentation_count,
        1
    );
    assert!(graph
        .find_by_schema("it:emergent/it_concept_public_ritual")
        .is_none());
}

#[test]
fn spaced_public_presentations_survive_stimulus_expiry_and_save_restore() {
    use intention_tower_game_lib::systems::cleanup::CleanupSystem;
    let mut world = load_level_from_path(&level_dir("pavlov")).expect("load pavlov");
    for tick in [1, 20, 40] {
        world.tick = tick;
        world.pending_events = vec![WorldEvent::SoundEmitted {
            source_entity_id: "pavlov".to_owned(),
            about: "it:concept/public-ritual".to_owned(),
            modality: "Social".to_owned(),
        }];
        PerceptionSystem.run(&mut world, 0.0);
        world.pending_events.clear();
        MemeEmergenceSystem.run(&mut world, 0.0);
        world.tick += 11;
        CleanupSystem.run(&mut world, 0.0);
        let observation = world.characters["dog"]
            .mind_graph
            .find_by_schema("it:concept/public-ritual")
            .unwrap();
        assert!(
            !observation.active,
            "memory must not keep the expired stimulus active"
        );
        world = serde_json::from_str(&serde_json::to_string(&world).unwrap()).unwrap();
    }
    let graph = &world.characters["dog"].mind_graph;
    assert_eq!(
        graph
            .find_by_schema("it:concept/public-ritual")
            .unwrap()
            .observation
            .as_ref()
            .unwrap()
            .presentation_count,
        3
    );
    assert!(graph
        .find_by_schema("it:emergent/it_concept_public_ritual")
        .is_some());
}

#[test]
fn a_costly_court_choice_rechecks_its_own_prompt_and_remaining_stamina_at_execution() {
    use intention_tower_game_lib::systems::{action_execution::ActionExecutionSystem, runner::SimulationRunner};
    let runner = SimulationRunner::new();
    let mut world = load_level_from_path(&level_dir("face-saving")).unwrap();
    let ask = "ask-court-recess";
    let stamina = "it:concept/stamina";
    world.pending_commands.push(command(&world, ask));
    for _ in 0..32 {
        runner.tick(&mut world, 0.5);
        if !world.characters["minister"].mind_graph.action_episodes.is_empty() { break; }
    }
    world.pending_commands.push(command(&world, "offer-place-of-honour"));
    runner.tick(&mut world, 0.5);
    let minister = |w: &intention_tower_game_lib::models::world_state::WorldState| w.characters["minister"].mind_graph.resource_value(stamina);
    assert_eq!(minister(&world), 1.0, "hearing the offer is not payment");
    let mut wrong = command(&world, ask);
    wrong.actor_id = "minister".into();
    world.pending_commands.push(wrong);
    for _ in 0..8 { runner.tick(&mut world, 0.5); }
    assert_eq!(world.characters["minister"].mind_graph.action_episodes.len(), 1);

    world.tick += 1;
    world.pending_commands.push(command(&world, ask));
    CommandSystem.run(&mut world, 0.5);
    // Warm the existing attention/selection pipeline, but pause before the motor.
    for _ in 0..2 {
        AttentionAllocationSystem.run(&mut world, 0.5);
        ActionSelectionSystem.run(&mut world, 0.5);
    }
    let graph = &world.characters["minister"].mind_graph;
    let request = graph.pending_action_request.as_ref().unwrap();
    assert_eq!(graph.nodes[&request.action_id].schema_id, "it:concept/keep-ceremony");
    let mut blocked = world.clone();
    // The next grounded step is 335 -> 375. This thin obstruction is missed
    // by endpoint-only collision, but lies on the actual walking segment.
    blocked.items.get_mut("ritual-vessel").unwrap().position.x = 355.0;
    blocked.items.get_mut("ritual-vessel").unwrap().position.y = 281.0;
    ActionExecutionSystem.run(&mut blocked, 0.5);
    assert_eq!(blocked.characters["minister"].position.x, 335.0);
    assert_eq!(minister(&blocked), 1.0);
    assert_eq!(blocked.characters["minister"].mind_graph.action_episodes.len(), 1);

    let mut other_floor = world.clone();
    other_floor.scene.platforms.push(intention_tower_game_lib::models::scene::Platform {
        id: "balcony".into(), x_min: 590.0, x_max: 690.0, y: 280.0,
    });
    ActionExecutionSystem.run(&mut other_floor, 0.5);
    assert_eq!(other_floor.characters["minister"].position.x, 335.0);
    assert_eq!(minister(&other_floor), 1.0);
    assert_eq!(other_floor.characters["minister"].mind_graph.action_episodes.len(), 1);
    let mut changed_terms = world.clone();
    changed_terms.tick += 1;
    changed_terms.pending_commands.push(command(&changed_terms, "offer-place-of-honour"));
    CommandSystem.run(&mut changed_terms, 0.5);
    ActionExecutionSystem.run(&mut changed_terms, 0.5);
    assert_eq!(minister(&changed_terms), 1.0, "a later offer cannot debit an earlier, still-live question");
    let mut expired = world.clone();
    expired.tick += 40;
    ActionExecutionSystem.run(&mut expired, 0.5);
    assert_eq!(minister(&expired), 1.0);
    assert_eq!(expired.characters["minister"].mind_graph.action_episodes.len(), 1);

    world.characters.get_mut("minister").unwrap().mind_graph.find_by_schema_mut(stamina).unwrap().value = 0.1;
    ActionExecutionSystem.run(&mut world, 0.5);
    assert_eq!(minister(&world), 0.1);
    assert_eq!(world.characters["minister"].mind_graph.action_episodes.len(), 1, "an unpaid attempt is not a physical result");
    runner.tick(&mut world, 0.5);
    let e = world.characters["minister"].mind_graph.action_episodes.last().unwrap();
    assert_eq!(e.action_schema_id, "it:concept/rest-in-shade", "the affordable alternative can use the still-open question");
    assert!(e.choice_cost.is_none());
    assert_eq!(minister(&world), 0.1);
}

#[test]
fn informed_choice_needs_both_personal_perspectives_before_a_fresh_roll_call() {
    use intention_tower_game_lib::models::{mind_graph::ActionPhysicalOutcome, world_state::WorldState};
    use intention_tower_game_lib::systems::runner::SimulationRunner;

    let runner = SimulationRunner::new();
    let one = "soldier-1";
    let chen = "chen-sheng";
    let wu = "wu-guang";
    let ask = "ask-camp-choice";
    let rain = "read-delay-notice";
    let discuss = "discuss-uncertain-future";
    let mut start = load_level_from_path(&level_dir("chen-sheng-uprising")).unwrap();
    let issue = |world: &mut WorldState, id: &str, actor: &str, target: &str| {
        tools::equip(world, actor, id);
        let mut cmd = command(world, id);
        cmd.actor_id = actor.into();
        cmd.target_id = Some(target.into());
        world.pending_commands.push(cmd);
        runner.tick(world, 0.5);
    };
    let ask_again = |world: &mut WorldState| {
        let old = world.characters[one].mind_graph.action_episodes.len();
        issue(world, ask, chen, one);
        for _ in 0..3 {
            if world.characters[one].mind_graph.action_episodes.len() > old { break; }
            runner.tick(world, 0.5);
        }
        let episodes = &world.characters[one].mind_graph.action_episodes;
        assert_eq!(episodes.len(), old + 1, "one motor decision per opportunity");
        let e = episodes.last().unwrap();
        assert!(matches!(e.physical_outcome, Some(ActionPhysicalOutcome::Choice)));
        e.action_schema_id.clone()
    };
    let objective = |world: &WorldState, id: &str| world.progress.objectives.iter()
        .find(|o| o.objective_id == id).unwrap().condition.evaluate(world);

    assert_eq!(ask_again(&mut start), "it:concept/surrender");
    assert!(objective(&start, "camp-first-report"));
    for (rain_to, alternative_to) in [("soldier-2", one), (one, "soldier-2")] {
        let mut partial = start.clone();
        issue(&mut partial, rain, chen, rain_to);
        issue(&mut partial, discuss, wu, alternative_to);
        for _ in 0..15 { runner.tick(&mut partial, 0.5); }
        assert_eq!(ask_again(&mut partial), "it:concept/surrender", "neither single input may switch the motor winner");
        assert!(!objective(&partial, "camp-risk-comparison"));
        assert!(!objective(&partial, "camp-changed-choice"));
    }

    let mut reversed = start.clone();
    issue(&mut reversed, discuss, wu, one);
    issue(&mut reversed, rain, chen, one);
    assert!(objective(&reversed, "camp-risk-comparison"), "the speakers can be heard in either order");
    assert!(!objective(&reversed, "camp-changed-choice"), "later information cannot retroactively credit an old choice");
    assert_eq!(ask_again(&mut reversed), "it:concept/rebel");
    assert!(objective(&reversed, "camp-changed-choice"));
    // Frozen evidence survives percept expiry; a selected flag or forced
    // motor episode without the winner's attributed input does not suffice.
    let g = &mut reversed.characters.get_mut(one).unwrap().mind_graph;
    g.remove_node("obs_it_concept_uncertain-future");
    assert!(objective(&reversed, "camp-changed-choice"));
    let mut forced = reversed.clone();
    let final_episode = forced.characters.get_mut(one).unwrap().mind_graph.action_episodes.last_mut().unwrap();
    final_episode.physical_outcome = None;
    assert!(!objective(&forced, "camp-changed-choice"), "the selected action/edge state alone is not a motor receipt");
    let mut late = reversed.clone();
    let e = late.characters.get_mut(one).unwrap().mind_graph.action_episodes.last_mut().unwrap();
    e.choice_inputs[0].presented_at = e.stimulus.as_ref().unwrap().presented_at;
    assert!(!objective(&late, "camp-changed-choice"), "both perspectives must precede the second opportunity");
    let e = reversed.characters.get_mut(one).unwrap().mind_graph.action_episodes.last_mut().unwrap();
    let alt = e.choice_inputs.iter_mut().find(|r| r.observation_schema_id == "it:concept/uncertain-future").unwrap();
    alt.emitter_id = Some(chen.into());
    assert!(!objective(&reversed, "camp-changed-choice"), "right information from a different speaker is not this conversation");
}

#[test]
fn market_requires_real_demand_funded_production_and_an_affordable_motor_purchase() {
    use intention_tower_game_lib::models::progress::LevelCondition;
    use intention_tower_game_lib::systems::action_execution::ActionExecutionSystem;
    use intention_tower_game_lib::systems::runner::SimulationRunner;
    let mut world = load_level_from_path(&level_dir("crowd")).expect("load crowd");
    let apply = |world: &mut intention_tower_game_lib::models::world_state::WorldState, id| {
        world.pending_commands.push(command(world, id));
        CommandSystem.run(world, 0.0);
    };
    let initial = world.economy.accounts.clone();
    apply(&mut world, "build-factory");
    apply(&mut world, "produce-batch");
    assert!(!world.economy.markets["product"].opened);
    assert_eq!(world.economy.accounts, initial);
    apply(&mut world, "place-billboard");
    EconomySystem.run(&mut world, 0.0);
    assert_eq!(world.economy.assets["product"].demand, 5.0);
    apply(&mut world, "build-factory");
    apply(&mut world, "build-factory"); // opening cost can only be incurred once
    assert_eq!(world.economy.accounts["player-capitalist"], 10.0);
    assert_eq!(world.items["product"].quantity, 0.0);
    // With smaller real batches, losing the race for the last unit must not
    // latch "selected" forever when the seller immediately restocks.
    let mut small = world.clone();
    let terms = small.economy.markets.get_mut("product").unwrap();
    terms.batch_size = 1;
    terms.batch_cost = 2.0;
    let runner = SimulationRunner::new();
    for expected in 1..=5 {
        apply(&mut small, "produce-batch");
        for _ in 0..3 {
            runner.tick(&mut small, 0.5);
            if small.economy.transactions.len() == expected { break; }
        }
        assert_eq!(small.economy.transactions.len(), expected);
        assert_eq!(small.economy.assets["product"].supply, 0.0);
    }
    *world.economy.accounts.get_mut("player-capitalist").unwrap() = 9.0;
    apply(&mut world, "produce-batch");
    assert_eq!(world.items["product"].quantity, 0.0);
    assert_eq!(world.economy.markets["product"].costs_incurred, 8.0);
    *world.economy.accounts.get_mut("player-capitalist").unwrap() = 10.0;
    apply(&mut world, "produce-batch");
    // Repeating a production request with excess capital must not oversupply.
    *world.economy.accounts.get_mut("player-capitalist").unwrap() = 1000.0;
    apply(&mut world, "produce-batch");
    assert_eq!(world.economy.markets["product"].costs_incurred, 18.0);
    assert_eq!(world.items["product"].quantity, 5.0);
    assert_eq!(world.economy.holdings["player-capitalist"]["product"], 5.0);
    ActionExecutionSystem.run(&mut world, 0.0);
    assert!(world.economy.transactions.is_empty(), "no request, no purchase");

    let poor = "citizen-1";
    *world.economy.accounts.get_mut(poor).unwrap() = 7.0;
    for _ in 0..8 { runner.tick(&mut world, 0.5); }
    assert_eq!(world.economy.transactions.len(), 4);
    assert_eq!(world.economy.assets["product"].supply, 1.0);
    assert_eq!(world.economy.accounts[poor], 7.0);
    let net = |minimum| LevelCondition::MarketProfit {
        item_id: "product".into(), distinct_buyers: 4, min_profit: minimum
    };
    assert!(net(14.0).evaluate(&world));
    assert!(!net(15.0).evaluate(&world), "32 gross − 8 opening − 10 batch = 14, regardless of other cash");
    let served = world.economy.transactions[0].buyer_id.clone();
    world.characters.get_mut(&served).unwrap().mind_graph.action_episodes.clear();
    assert!(!net(14.0).evaluate(&world), "a ledger row alone is not autonomous motor evidence");
}

#[test]
fn repeated_food_and_auditory_stimuli_are_associations_not_public_memes() {
    let mut world = load_level_from_path(&level_dir("pavlov")).unwrap();
    for tick in 1..=4 {
        world.tick = tick;
        world.pending_events = vec![
            WorldEvent::SoundEmitted {
                source_entity_id: "pavlov".into(),
                about: "it:concept/bell".into(),
                modality: "Auditory".into(),
            },
            WorldEvent::FoodPresented {
                source_entity_id: "pavlov".into(),
                about: "schema:Food".into(),
            },
        ];
        PerceptionSystem.run(&mut world, 0.0);
        world.pending_events.clear();
        MemeEmergenceSystem.run(&mut world, 0.0);
    }
    assert!(world.characters["dog"]
        .mind_graph
        .nodes
        .values()
        .all(|node| node.node_type != intention_tower_game_lib::models::mind_node::NodeType::Meme));
}

#[test]
fn own_action_echo_is_not_a_meme_but_another_character_can_observe_it() {
    let mut world = load_level_from_path(&level_dir("pavlov")).unwrap();
    for tick in 1..=3 {
        world.tick = tick;
        world.pending_events = vec![WorldEvent::SoundEmitted {
            source_entity_id: "dog".into(),
            about: "it:concept/public-ritual".into(),
            modality: "Social".into(),
        }];
        PerceptionSystem.run(&mut world, 0.0);
        world.pending_events.clear();
        MemeEmergenceSystem.run(&mut world, 0.0);
    }
    assert!(world.characters["dog"]
        .mind_graph
        .find_by_schema("it:emergent/it_concept_public_ritual")
        .is_none());
    assert!(world.characters["pavlov"]
        .mind_graph
        .find_by_schema("it:emergent/it_concept_public_ritual")
        .is_some());
}

#[test]
fn belief_suppression_is_effective_but_never_erodes_base_instinct_strength() {
    let mut world =
        load_level_from_path(&level_dir("water-is-poison")).expect("load water-is-poison");
    world
        .pending_commands
        .push(command(&world, "activate-mind-stamp"));
    CommandSystem.run(&mut world, 0.0);
    let original_strength = world.characters["subject"]
        .mind_graph
        .find_by_schema("it:concept/thirst")
        .expect("thirst")
        .strength;

    BeliefConflictSystem.run(&mut world, 1.0);
    BeliefConflictSystem.run(&mut world, 1.0);
    let thirst = world.characters["subject"]
        .mind_graph
        .find_by_schema("it:concept/thirst")
        .expect("thirst");
    assert!(thirst.suppression > 0.0);
    assert_eq!(thirst.strength, original_strength);
    assert!(thirst.effective_strength() < thirst.strength);
}
