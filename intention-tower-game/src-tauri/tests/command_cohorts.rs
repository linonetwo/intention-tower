use std::path::PathBuf;

use intention_tower_game_lib::command_rules::command_available;
use intention_tower_game_lib::level_loader::load_level_from_path;
use intention_tower_game_lib::models::commands::CommandDTO;
use intention_tower_game_lib::models::events::WorldEvent;
use intention_tower_game_lib::models::world_state::WorldState;
use intention_tower_game_lib::systems::runner::SimulationRunner;

fn load(id: &str) -> WorldState {
    load_level_from_path(
        &PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("../assets/levels")
            .join(id),
    )
    .unwrap()
}

fn execute(world: &mut WorldState, command_id: &str, target: &str) -> Vec<WorldEvent> {
    execute_as(world, "ideologue", command_id, target)
}

fn execute_as(
    world: &mut WorldState,
    actor: &str,
    command_id: &str,
    target: &str,
) -> Vec<WorldEvent> {
    let command = world
        .command_defs
        .iter()
        .find(|c| c.command_id == command_id)
        .unwrap()
        .clone();
    world.pending_commands.push(CommandDTO {
        command_id: command_id.into(),
        actor_id: actor.into(),
        target_id: Some(target.into()),
        effects: command.effect_templates,
    });
    SimulationRunner::new().tick(world, 0.5)
}

fn faith_weight(world: &WorldState, character_id: &str) -> Option<f64> {
    binding_weight(
        world,
        character_id,
        "it:concept/ideology",
        "it:concept/struggle-action",
    )
}

fn binding_weight(
    world: &WorldState,
    character_id: &str,
    source: &str,
    target: &str,
) -> Option<f64> {
    let graph = &world.characters[character_id].mind_graph;
    graph
        .edges
        .values()
        .find(|edge| {
            graph
                .nodes
                .get(&edge.source_instance_id)
                .is_some_and(|node| node.schema_id == source)
                && graph
                    .nodes
                    .get(&edge.target_instance_id)
                    .is_some_and(|node| node.schema_id == target)
        })
        .map(|edge| edge.weight)
}

#[test]
fn gesture_teaching_creates_the_discipline_binding_for_each_student() {
    for target in ["tim", "student-a", "student-b"] {
        let mut world = load("the-wave");
        let weight = |world: &WorldState| {
            binding_weight(world, target, "it:concept/discipline", "it:concept/obey")
        };
        assert_eq!(weight(&world), None);
        let premature = execute_as(&mut world, "teacher-wenger", "enforce-discipline", target);
        assert!(
            premature.iter().any(|event| matches!(event,
            WorldEvent::CommandRejected { reason, .. } if reason == "no_effect_applied")),
            "{target}: {premature:?}"
        );
        assert!(!world
            .progress
            .command_counts
            .contains_key("enforce-discipline"));

        let taught = execute_as(&mut world, "teacher-wenger", "teach-gesture", target);
        assert!(taught.iter().any(|event| matches!(event,
            WorldEvent::CommandExecuted { command_id, .. } if command_id == "teach-gesture")));
        let obey_id = world.characters[target]
            .mind_graph
            .find_by_schema("it:concept/obey")
            .unwrap()
            .instance_id
            .clone();
        assert!(
            taught.iter().any(|event| matches!(event,
            WorldEvent::EdgeCreated { character_id, target_id, .. }
                if character_id == target && target_id == &obey_id)),
            "{target}: {taught:?}"
        );
        let before =
            weight(&world).expect("teaching integrates discipline with the existing action");
        let enforced = execute_as(&mut world, "teacher-wenger", "enforce-discipline", target);
        assert!(enforced.iter().any(|event| matches!(event,
            WorldEvent::CommandExecuted { command_id, .. } if command_id == "enforce-discipline")));
        assert!(weight(&world).unwrap() > before);
        assert_eq!(
            world.progress.command_counts.get("enforce-discipline"),
            Some(&1)
        );
        assert!(world.characters[target]
            .mind_graph
            .find_by_schema("it:concept/collective-power")
            .is_none());
    }
}

#[test]
fn rumor_can_bind_an_action_but_cannot_manufacture_a_measurement() {
    let mut world = load("ideology");
    let graph = &world.characters["skeptic"].mind_graph;
    assert!(graph.find_by_schema("it:concept/ideology").is_none());
    let action = graph.find_by_schema("it:concept/struggle-action").unwrap();
    assert!(!action.active);
    assert_eq!(action.value, 0.0);
    assert_eq!(action.action.as_ref().unwrap().proficiency_level, 0.2);
    assert_eq!(faith_weight(&world, "skeptic"), None);

    let preached = execute(&mut world, "preach", "skeptic");
    assert!(preached.iter().any(|event| matches!(event,
        WorldEvent::CommandExecuted { command_id, .. } if command_id == "preach")));
    assert!(preached.iter().any(|event| matches!(event,
        WorldEvent::EdgeCreated { character_id, target_id, .. }
            if character_id == "skeptic" && target_id == "skp-struggle-action")));
    assert!(faith_weight(&world, "skeptic").unwrap() > 0.0);
    assert!(world.lamp_lab.as_ref().unwrap().trials.is_empty());
    assert!(world.progress.objectives.iter().all(|o| !o.completed));
}

#[test]
fn guild_commands_are_limited_to_the_authored_speaker_and_audience() {
    let world = load("ideology");
    let ask = world
        .command_defs
        .iter()
        .find(|c| c.command_id == "ask-guild-question")
        .unwrap();
    assert!(!command_available(ask, "skeptic", Some("believer"), &world));
    assert!(!command_available(
        ask,
        "ideologue",
        Some("skeptic"),
        &world
    ));
    let fit = world
        .command_defs
        .iter()
        .find(|c| c.command_id == "fit-restored-plate")
        .unwrap();
    assert!(!command_available(fit, "believer", None, &world));
}

#[test]
fn comparisons_require_two_personally_observed_motors_and_settle_once_per_plate() {
    use intention_tower_game_lib::models::lamp_lab::{Plate, Stage};
    let mut world = load("ideology");
    let runner = SimulationRunner::new();
    assert_eq!(world.lamp_lab.as_ref().unwrap().reading_id, None);
    let settle = |w: &mut WorldState, test: &dyn Fn(&WorldState) -> bool| {
        for _ in 0..32 {
            if test(w) {
                return;
            }
            runner.tick(w, 0.5);
        }
        assert!(test(w), "expected motor did not settle");
    };
    let trial = |w: &mut WorldState, caster| {
        let start = w.lamp_lab.as_ref().unwrap().trials.len();
        execute(w, "try-lamp", caster);
        settle(w, &|w| {
            w.lamp_lab.as_ref().unwrap().trials.len() == start + 1
        });
    };
    // An eager experimenter can fit the apparatus, but cannot miss the
    // baseline and irreversibly weaken the only edge needed to answer it.
    for caster in ["skeptic", "believer"] {
        let events = execute(&mut world, "try-lamp", caster);
        assert!(events
            .iter()
            .any(|e| matches!(e, WorldEvent::CommandRejected { .. })));
    }
    execute(&mut world, "fit-restored-plate", "");
    assert_eq!(world.lamp_lab.as_ref().unwrap().plate, Plate::Restored);
    execute(&mut world, "fit-worn-plate", "");
    assert!(world.lamp_lab.as_ref().unwrap().trials.is_empty());
    execute(&mut world, "ask-guild-question", "believer");
    settle(&mut world, &|w| {
        w.lamp_lab.as_ref().unwrap().evidence(w, Stage::Initial)
    });

    // Change the plate while the pupil is still walking, with the believer
    // in another room. The trial uses the plate at arrival and actual viewers.
    let home = world.entity_room("believer").unwrap().to_owned();
    world
        .character_rooms
        .insert("believer".into(), "outside".into());
    execute(&mut world, "try-lamp", "skeptic");
    assert!(world.lamp_lab.as_ref().unwrap().trials.is_empty());
    execute(&mut world, "fit-restored-plate", "");
    settle(&mut world, &|w| {
        !w.lamp_lab.as_ref().unwrap().trials.is_empty()
    });
    let unseen = &world.lamp_lab.as_ref().unwrap().trials[0];
    assert_eq!(world.lamp_lab.as_ref().unwrap().reading_id, Some(unseen.id));
    assert_eq!((unseen.plate, unseen.marks), (Plate::Restored, 4));
    assert!(unseen.observer_ids.iter().any(|id| id == "skeptic"));
    assert!(!unseen.observer_ids.iter().any(|id| id == "believer"));
    world.character_rooms.insert("believer".into(), home);
    trial(&mut world, "believer");
    trial(&mut world, "believer");
    assert!(world.lamp_lab.as_ref().unwrap().comparisons.is_empty());

    trial(&mut world, "skeptic");
    trial(&mut world, "skeptic");
    let lab = world.lamp_lab.as_ref().unwrap();
    assert_eq!(lab.comparisons.len(), 1);
    assert_eq!(lab.reading_id, Some(5));
    let pair = &lab.comparisons[0];
    assert_eq!(
        (
            pair.plate,
            pair.legacy_trial_id,
            pair.first_generation_trial_id
        ),
        (Plate::Restored, 3, 4)
    );
    assert!(lab.evidence(&world, Stage::Comparison));
    assert!(!lab.evidence(&world, Stage::Revised));
    assert_eq!(
        world.characters["believer"].mind_graph.edges["lineage-to-repeat"].weight,
        pair.after
    );

    execute(&mut world, "fit-restored-plate", ""); // already fitted: rejected, latch intact
    assert_eq!(world.lamp_lab.as_ref().unwrap().reading_id, Some(5));
    execute(&mut world, "fit-worn-plate", "");
    assert_eq!(world.lamp_lab.as_ref().unwrap().reading_id, None);
    assert_eq!(world.lamp_lab.as_ref().unwrap().trials.len(), 5);
    trial(&mut world, "skeptic");
    trial(&mut world, "believer");
    let lab = world.lamp_lab.as_ref().unwrap();
    assert_eq!(lab.comparisons.len(), 2);
    assert_eq!(lab.reading_id, Some(7));
    assert_eq!(lab.comparisons[1].plate, Plate::Worn);
    assert_eq!(
        lab.trials.iter().map(|t| t.marks).collect::<Vec<_>>(),
        [4, 4, 4, 4, 4, 2, 2]
    );
    assert!(
        !lab.evidence(&world, Stage::Revised),
        "a new question and physical answer are still needed"
    );
    for _ in 0..128 {
        runner.tick(&mut world, 0.5);
    }
    assert!(world
        .lamp_lab
        .as_ref()
        .unwrap()
        .evidence(&world, Stage::Comparison));
    execute(&mut world, "ask-guild-question", "believer");
    settle(&mut world, &|w| {
        w.lamp_lab.as_ref().unwrap().evidence(w, Stage::Revised)
    });
}

#[test]
fn persuasion_only_targets_luddites_without_overconstraining_bci() {
    let world = load("destroy-hive-mind");
    let persuade = world
        .command_defs
        .iter()
        .find(|c| c.command_id == "persuade-luddite")
        .unwrap();
    for target in ["luddite-1", "luddite-2"] {
        assert!(command_available(
            persuade,
            "player-agent",
            Some(target),
            &world
        ));
        assert!(!command_available(persuade, target, Some(target), &world));
    }
    for target in ["player-agent", "hive-mind", "outsider"] {
        assert!(!command_available(
            persuade,
            "player-agent",
            Some(target),
            &world
        ));
    }
    let hack = world
        .command_defs
        .iter()
        .find(|c| c.command_id == "hack-bci")
        .unwrap();
    assert!(command_available(
        hack,
        "player-agent",
        Some("hive-mind"),
        &world
    ));
}
