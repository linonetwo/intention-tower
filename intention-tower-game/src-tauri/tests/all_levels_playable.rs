use std::path::{Path, PathBuf};

use intention_tower_game_lib::command_rules::command_available;
use intention_tower_game_lib::level_loader::load_level_from_path;
use intention_tower_game_lib::models::commands::{CommandDTO, TargetingMode};
use intention_tower_game_lib::models::events::WorldEvent;
use intention_tower_game_lib::models::progress::LevelStatus;
use intention_tower_game_lib::models::world_state::WorldState;
use intention_tower_game_lib::systems::runner::SimulationRunner;

fn levels_dir() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .expect("src-tauri has an app parent")
        .join("assets/levels")
}

fn act(
    world: &mut WorldState,
    runner: &SimulationRunner,
    actor: &str,
    target: Option<&str>,
    command_id: &str,
    times: usize,
) {
    for _ in 0..times {
        assert_eq!(
            world.progress.status,
            LevelStatus::InProgress,
            "level {} became terminal before action {}",
            world.level_id,
            command_id
        );
        let command = world
            .command_defs
            .iter()
            .find(|command| command.command_id == command_id)
            .unwrap_or_else(|| panic!("{}: missing command {}", world.level_id, command_id))
            .clone();
        assert!(
            command_available(&command, actor, target, world),
            "{}: command {} unavailable for actor={} target={:?}",
            world.level_id,
            command_id,
            actor,
            target
        );

        let effective_target = match command.targeting {
            TargetingMode::NoTarget => None,
            TargetingMode::RequiresTarget | TargetingMode::OptionalTarget => {
                target.map(str::to_owned)
            }
        };
        world.pending_commands.push(CommandDTO {
            command_id: command_id.to_owned(),
            actor_id: actor.to_owned(),
            target_id: effective_target,
            effects: command.effect_templates,
        });
        let events = runner.tick(world, 0.5);
        assert!(
            events.iter().any(|event| matches!(event,
                WorldEvent::CommandExecuted { command_id: executed, .. } if executed == command_id
            )),
            "{}: authored route command {} must apply a real effect; events={:?}, counts={:?}, targets={:?}",
            world.level_id,
            command_id,
            events,
            world.progress.command_counts,
            world.progress.command_targets
        );
    }
}

fn billi_diagnostic(world: &WorldState) -> String {
    let graph = &world.characters["cat-billi"].mind_graph;
    let weights: Vec<_> = graph.edges.values().filter(|e| e.target_instance_id == "cat-press-button" || e.target_instance_id == "cat-press-catnip-button").map(|e| (&e.edge_id, e.weight)).collect();
    format!("tick={}, hunger={}, curiosity={}, last={:?}, weights={weights:?}, objectives={:?}", world.tick, graph.nodes["cat-hunger"].value, graph.nodes["cat-curiosity"].value, graph.action_episodes.last(), world.progress.objectives.iter().map(|o| (&o.objective_id, o.completed)).collect::<Vec<_>>())
}

fn play_scenario(level_id: &str, world: &mut WorldState, runner: &SimulationRunner) {
    match level_id {
        "antimeme-division" => {
            let walk_to = |world: &mut WorldState, destination: f64| {
                for _ in 0..100 {
                    let dx = destination - world.characters["antimeme-agent"].position.x;
                    if dx.abs() < 0.001 {
                        return;
                    }
                    intention_tower_game_lib::movement::move_character(
                        world,
                        "antimeme-agent",
                        dx.clamp(-40.0, 40.0),
                        0.0,
                    )
                    .unwrap();
                }
                panic!("antimeme route could not reach {destination}");
            };
            // An actual forgotten revisit, not command counts, starts the investigation.
            walk_to(world, 820.0);
            walk_to(world, 780.0);
            for _ in 0..6 {
                runner.tick(world, 0.5);
            }
            walk_to(world, 820.0);
            walk_to(world, 780.0);
            act(
                world,
                runner,
                "antimeme-agent",
                Some("bystander"),
                "ask-bystander",
                1,
            );
            act(world, runner, "antimeme-agent", None, "take-memory-drug", 1);
            walk_to(world, 820.0);
            act(
                world,
                runner,
                "antimeme-agent",
                None,
                "remember-this-place",
                1,
            );
            walk_to(world, 780.0);
            for _ in 0..6 {
                runner.tick(world, 0.5);
            }
            walk_to(world, 820.0);
            runner.tick(world, 0.5);
        }
        "chen-sheng-uprising" => {
            let ask = |world: &mut WorldState, id: &str, expected: &str| {
                let count = world.characters[id].mind_graph.action_episodes.len();
                act(world, runner, "chen-sheng", Some(id), "ask-camp-choice", 1);
                for _ in 0..6 {
                    if world.characters[id].mind_graph.action_episodes.len() > count { break; }
                    runner.tick(world, 0.5);
                }
                let graph = &world.characters[id].mind_graph;
                assert_eq!(graph.action_episodes.len(), count + 1, "{id} must answer a new roll call");
                let episode = graph.action_episodes.last().unwrap();
                assert_eq!(episode.action_schema_id, expected, "incorrect answer from {id} on T{}", world.tick);
                assert_eq!(episode.stimulus.as_ref().unwrap().emitter_id.as_deref(), Some("chen-sheng"));
                assert!(matches!(episode.physical_outcome,
                    Some(intention_tower_game_lib::models::mind_graph::ActionPhysicalOutcome::Choice)));
            };
            ask(world, "soldier-1", "it:concept/surrender");
            act(world, runner, "chen-sheng", Some("soldier-1"), "read-delay-notice", 1);
            // The deadline alone has changed the calculation, but not its winner.
            ask(world, "soldier-1", "it:concept/surrender");
            act(world, runner, "wu-guang", Some("soldier-1"), "discuss-uncertain-future", 1);
            assert_eq!(world.progress.status, LevelStatus::InProgress, "two statements are not a choice");
            // A neighbor can reach his own decision without deciding for Conscript A.
            act(world, runner, "chen-sheng", Some("soldier-2"), "read-delay-notice", 1);
            act(world, runner, "wu-guang", Some("soldier-2"), "discuss-uncertain-future", 1);
            ask(world, "soldier-2", "it:concept/rebel");
            assert_eq!(world.progress.status, LevelStatus::InProgress);
            assert!(world.characters["soldier-3"].mind_graph.action_episodes.is_empty());
            ask(world, "soldier-1", "it:concept/rebel");
            assert_eq!(world.progress.status, LevelStatus::Won);
        }
        "collapse" => {
            act(
                world,
                runner,
                "student-worker",
                Some("student-worker"),
                "deliver-bad-news",
                2,
            );
            act(
                world,
                runner,
                "student-worker",
                Some("student-worker"),
                "add-pressure",
                1,
            );
            act(
                world,
                runner,
                "student-worker",
                Some("student-worker"),
                "encourage-intrinsic",
                2,
            );
        }
        "consumerism-magic" => ink_refill_route(world, runner),
        "crowd" => crowd_market_route(world, runner),
        "cthulhu" => {
            act(
                world,
                runner,
                "investigator",
                Some("investigator"),
                "read-necronomicon",
                1,
            );
            act(world, runner, "investigator", None, "close-book", 1);
            act(
                world,
                runner,
                "investigator",
                Some("victim"),
                "investigate-victim",
                1,
            );
        }
        "cyber-dream" => {
            let walk = |w: &mut WorldState, x: f64| {
                for _ in 0..150 {
                    let dx = x - w.characters["player"].position.x;
                    if dx.abs() < 0.001 {
                        return;
                    }
                    intention_tower_game_lib::movement::move_character(
                        w,
                        "player",
                        dx.clamp(-40.0, 40.0),
                        0.0,
                    )
                    .unwrap();
                }
                panic!("cannot reach {x}");
            };
            walk(world, 1100.0);
            act(world, runner, "player", None, "examine-reality", 1);
            walk(world, 200.0);
            act(world, runner, "player", None, "enter-vr", 1);
            walk(world, 2600.0);
            act(world, runner, "player", None, "examine-reality", 1);
            act(world, runner, "player", None, "earn-virtual-reward", 1);
            walk(world, 3000.0);
            act(world, runner, "player", None, "enter-vr", 1);
            walk(world, 4300.0);
            act(world, runner, "player", None, "examine-reality", 1);
            act(world, runner, "player", None, "compare-layers", 1);
            walk(world, 3400.0);
            act(world, runner, "player", None, "exit-vr", 1);
            walk(world, 1800.0);
            act(world, runner, "player", None, "exit-vr", 1);
            walk(world, 1300.0);
            act(world, runner, "player", None, "satisfy-real-need", 1);
        }
        "destroy-hive-mind" => {
            act(world, runner, "player-agent", None, "defend-station", 2);
            for target in ["luddite-1", "luddite-2"] {
                act(
                    world,
                    runner,
                    "player-agent",
                    Some(target),
                    "pheromone-attack",
                    1,
                );
            }
            act(
                world,
                runner,
                "player-agent",
                Some("hive-mind"),
                "hack-bci",
                1,
            );
            for target in ["luddite-1", "luddite-2"] {
                act(
                    world,
                    runner,
                    "player-agent",
                    Some(target),
                    "persuade-luddite",
                    2,
                );
            }
        }
        "face-saving" => court_recess_route(world, runner),
        "gosling" => {
            act(
                world,
                runner,
                "lorenz",
                Some("gosling"),
                "approach-gosling",
                1,
            );
            act(world, runner, "lorenz", Some("gosling"), "move-away", 1);
            for _ in 0..12 {
                runner.tick(world, 0.5);
            }
        }
        "hive-self" => {
            for target in ["clone-a", "clone-b", "clone-c"] {
                act(
                    world,
                    runner,
                    "clone-a",
                    Some(target),
                    "reduce-resources",
                    1,
                );
            }
            for target in ["clone-b", "clone-c"] {
                act(world, runner, "clone-a", Some(target), "inject-distrust", 1);
                act(
                    world,
                    runner,
                    "clone-a",
                    Some(target),
                    "reinforce-protocol",
                    1,
                );
            }
        }
        "ideology" => lantern_guild_route(world, runner),
        "illusion-trap" => {
            act(world, runner, "illusionist", Some("trapped-person"), "call-name", 1);
            runner.tick(world, 0.5);
            assert!(world.progress.objectives.iter().any(|o| o.objective_id == "stay-in-dream" && o.completed));
            act(world, runner, "illusionist", Some("trapped-person"), "trigger-memory-fragment", 1);
            act(world, runner, "illusionist", Some("trapped-person"), "call-name", 1);
            runner.tick(world, 0.5);
            assert_eq!(world.layered_world["trapped-person"].context_id, "waking-room");
            assert_eq!(world.progress.status, LevelStatus::InProgress, "return alone cannot prove danger was perceived");
            act(world, runner, "trapped-person", None, "observe-real-danger", 1);
        }
        "internet-addict" => { teen_choice_route(world, runner); },
        "meme-magic" => {
            act(world, runner, "meme-engineer", None, "craft-normal-meme", 1);
            act(world, runner, "meme-engineer", None, "craft-magic-meme", 1);
            act(
                world,
                runner,
                "meme-engineer",
                Some("meme-target"),
                "inject-meme",
                1,
            );
            act(
                world,
                runner,
                "meme-engineer",
                Some("meme-target"),
                "observe-binding",
                1,
            );
            act(
                world,
                runner,
                "meme-engineer",
                Some("meme-target"),
                "spread-via-carrier",
                2,
            );
        }
        "pavlov" => {
            for _ in 0..3 {
                act(world, runner, "pavlov", Some("dog"), "ring-bell", 1);
                act(world, runner, "pavlov", Some("dog"), "feed", 1);
                for _ in 0..11 {
                    runner.tick(world, 1.0);
                }
                assert_eq!(
                    world.progress.status,
                    LevelStatus::InProgress,
                    "rewarded training must not count as an independent bell test"
                );
            }
            act(world, runner, "pavlov", Some("dog"), "ring-bell", 1);
            runner.tick(world, 1.0);
            assert!(world.characters["dog"].mind_graph.nodes["dog-salivate"].active);
            assert!(!world.characters["dog"].mind_graph.nodes["obs_it_concept_see-food"].active);
            assert_eq!(
                world.progress.status,
                LevelStatus::InProgress,
                "must wait out the no-reward window before verifying independence"
            );
            for _ in 0..10 {
                runner.tick(world, 1.0);
            }
            assert_eq!(world.progress.status, LevelStatus::InProgress, "an unplayed slow cue is not evidence");
            for _ in 0..2 {
                act(world, runner, "pavlov", Some("dog"), "ring-slow-metronome", 1);
                for _ in 0..11 { runner.tick(world, 1.0); }
            }
        }
        "postmodern-vagrant" => {
            let traveler = "protagonist";
            let host = "vagrant-leader";
            let settle = |world: &mut WorldState, actor: &str, action: &str, x: f64| {
                for _ in 0..42 {
                    let person = &world.characters[actor];
                    if person.mind_graph.action_episodes.iter().any(|e| e.action_schema_id == action) {
                        assert_eq!((person.position.x, person.position.y), (x, 300.0));
                        return;
                    }
                    runner.tick(world, 0.5);
                }
                panic!("wayside: {actor} never completed {action}: {:?}", world.characters[actor].mind_graph.action_episodes);
            };
            act(world, runner, "friend", Some(traveler), "trace-poster-source", 1);
            settle(world, traveler, "it:concept/read-poster-source", 410.0);
            let town_hunger = world.characters[traveler].mind_graph.nodes["pro-hunger"].value;
            for _ in 0..40 {
                let dx = 1730.0 - world.characters[traveler].position.x;
                if dx.abs() < 0.001 { break; }
                intention_tower_game_lib::movement::move_character(world, traveler, dx.clamp(-40.0, 40.0), 0.0).unwrap();
                runner.tick(world, 0.5);
            }
            assert_eq!(world.entity_room(traveler), Some("camp"));
            let trail_hunger = world.characters[traveler].mind_graph.nodes["pro-hunger"].value;
            assert!(trail_hunger > town_hunger);
            act(world, runner, traveler, None, "catch-your-breath", 1);
            act(world, runner, host, Some(traveler), "offer-camp-stew", 1);
            settle(world, traveler, "it:concept/save-bowl-for-later", 1815.0);
            assert_eq!(world.items["camp-stew"].quantity, 1.0);
            assert_eq!(world.characters[traveler].mind_graph.nodes["pro-hunger"].value, trail_hunger);
            for _ in 0..26 { runner.tick(world, 0.5); }
            act(world, runner, host, Some(traveler), "offer-camp-stew", 1);
            settle(world, traveler, "it:concept/eat-camp-stew", 1815.0);
            assert_eq!(world.items["camp-stew"].quantity, 0.0);
            assert!(world.characters[traveler].mind_graph.nodes["pro-hunger"].value < trail_hunger);
            act(world, runner, host, Some(traveler), "invite-at-shelter", 1);
            settle(world, traveler, "it:concept/rest-at-camp", 1965.0);
            act(world, runner, host, Some("vagrant-1"), "offer-spare-patch", 1);
            settle(world, "vagrant-1", "it:concept/fit-first-patch", 2135.0);
            assert_eq!(world.progress.status, LevelStatus::InProgress);
            act(world, runner, host, Some(traveler), "invite-at-shelter", 1);
            settle(world, traveler, "it:concept/repair-rain-shelter", 2225.0);
        }
        "smart-cat" => {
            act(
                world,
                runner,
                "trainer",
                Some("cat-billi"),
                "show-button",
                1,
            );
            // Demonstration is observation, not a command that puppets the
            // cat's action or secretly supplies food. Establish its predictor
            // with real, later reward before asking for a selected action.
            for _ in 0..3 {
                act(
                    world,
                    runner,
                    "trainer",
                    Some("cat-billi"),
                    "demonstrate-press",
                    1,
                );
                act(world, runner, "trainer", Some("cat-billi"), "feed", 1);
                for _ in 0..11 {
                    runner.tick(world, 0.5);
                }
            }
            'food: for trial in 0..30 {
                for _ in 0..40 {
                    let graph = &world.characters["cat-billi"].mind_graph;
                    if world.progress.objectives.iter().any(|o| o.objective_id == "verify-cat-action" && o.completed) {
                        break 'food;
                    }
                    if graph.nodes["cat-hunger"].value >= 0.65
                        && graph.nodes["cat-hunger"].value > graph.nodes["cat-curiosity"].value
                        && !graph.nodes["cat-press-button"]
                            .action
                            .as_ref()
                            .unwrap()
                            .selected
                    {
                        break;
                    }
                    if graph.nodes["cat-curiosity"].value >= graph.nodes["cat-hunger"].value {
                        act(world, runner, "trainer", Some("cat-billi"), "offer-catnip", 1);
                    }
                    if world.characters["cat-billi"].mind_graph.nodes["cat-press-button"].action.as_ref().unwrap().selected {
                        act(world, runner, "trainer", Some("cat-billi"), "feed", 1);
                    }
                    runner.tick(world, 0.5);
                }
                if world.progress.objectives.iter().any(|o| o.objective_id == "verify-cat-action" && o.completed) {
                    break 'food;
                }
                let before = world.characters["cat-billi"]
                    .mind_graph
                    .action_episodes
                    .len();
                assert!(
                    world.characters["cat-billi"].mind_graph.nodes["cat-hunger"].value >= 0.65
                        && !world.characters["cat-billi"].mind_graph.nodes["cat-press-button"]
                            .action
                            .as_ref()
                            .unwrap()
                            .selected,
                    "smart-cat trial {trial}: hungry response failed to reset within 300 ticks; hunger={}, curiosity={}, selected={}, objective={:?}", world.characters["cat-billi"].mind_graph.nodes["cat-hunger"].value, world.characters["cat-billi"].mind_graph.nodes["cat-curiosity"].value, world.characters["cat-billi"].mind_graph.nodes["cat-press-button"].action.as_ref().unwrap().selected, world.progress.objectives.iter().find(|o| o.objective_id == "verify-cat-action")
                );
                act(
                    world,
                    runner,
                    "trainer",
                    Some("cat-billi"),
                    "demonstrate-press",
                    1,
                );
                for _ in 0..6 {
                    if world.characters["cat-billi"]
                        .mind_graph
                        .action_episodes
                        .len()
                        > before
                    {
                        break;
                    }
                    runner.tick(world, 0.5);
                }
                assert!(
                    world.characters["cat-billi"]
                        .mind_graph
                        .action_episodes
                        .len()
                        > before,
                    "smart-cat trial {trial}: no actual new response"
                );
                if world.progress.status == LevelStatus::Won {
                    return;
                }
                act(
                    world,
                    runner,
                    "trainer",
                    Some("cat-billi"),
                    "feed-after-press",
                    1,
                );
                assert!(world.characters["cat-billi"]
                    .mind_graph
                    .action_episodes
                    .last()
                    .unwrap()
                    .rewarded_at
                    .is_some());
                assert!(
                    world.characters["cat-billi"]
                        .mind_graph
                        .action_episodes
                        .last()
                        .unwrap()
                        .reinforcement_dopamine_spent
                        > 0.0
                );
                for _ in 0..12 {
                    runner.tick(world, 0.5);
                }
            }
            for _ in 0..300 {
                runner.tick(world, 0.5);
            }
            assert!(
                world.characters["cat-billi"]
                    .mind_graph
                    .action_episodes
                    .iter()
                    .any(|episode| episode.autonomous),
                "smart-cat: only real unprompted hungry motor evidence completes the route"
            );
            for _ in 0..3 {
                act(world, runner, "trainer", Some("cat-billi"), "demonstrate-catnip-press", 1);
                act(world, runner, "trainer", Some("cat-billi"), "offer-catnip", 1);
                for _ in 0..11 { runner.tick(world, 0.5); }
            }
            for trial in 0..30 {
                let mut ready = false;
                for _ in 0..40 {
                    if world.progress.status == LevelStatus::Won { eprintln!("Billi tick={} commands={:?}", world.tick, world.progress.command_counts); return; }
                    let graph = &world.characters["cat-billi"].mind_graph;
                    if graph.nodes["cat-curiosity"].value >= 0.65 && graph.nodes["cat-curiosity"].value > graph.nodes["cat-hunger"].value && !graph.nodes["cat-press-catnip-button"].action.as_ref().unwrap().selected { ready = true; break; }
                    if graph.nodes["cat-hunger"].value >= graph.nodes["cat-curiosity"].value { act(world, runner, "trainer", Some("cat-billi"), "feed", 1); }
                    if world.characters["cat-billi"].mind_graph.nodes["cat-press-catnip-button"].action.as_ref().unwrap().selected { act(world, runner, "trainer", Some("cat-billi"), "offer-catnip", 1); }
                    runner.tick(world, 0.5);
                }
                assert!(ready, "catnip trial {trial}: no eligible need state; {}", billi_diagnostic(world));
                let before = world.characters["cat-billi"].mind_graph.action_episodes.len();
                act(world, runner, "trainer", Some("cat-billi"), "demonstrate-catnip-press", 1);
                for _ in 0..6 {
                    if world.characters["cat-billi"].mind_graph.action_episodes[before..].iter().any(|e| e.action_schema_id == "it:concept/press-catnip-button") { break; }
                    runner.tick(world, 0.5);
                }
                if world.progress.status == LevelStatus::Won { eprintln!("Billi tick={} commands={:?}", world.tick, world.progress.command_counts); return; }
                assert!(world.characters["cat-billi"].mind_graph.action_episodes[before..].iter().any(|e| e.action_schema_id == "it:concept/press-catnip-button"), "catnip demonstration produced no press at tick {}, hunger {}, curiosity {}, selected {}", world.tick, world.characters["cat-billi"].mind_graph.nodes["cat-hunger"].value, world.characters["cat-billi"].mind_graph.nodes["cat-curiosity"].value, world.characters["cat-billi"].mind_graph.nodes["cat-press-catnip-button"].action.as_ref().unwrap().selected);
                act(world, runner, "trainer", Some("cat-billi"), "reward-catnip-press", 1);
                for _ in 0..12 { runner.tick(world, 0.5); }
            }
            panic!("catnip trial limit reached; {}", billi_diagnostic(world));
        }
        "the-wave" => {
            use intention_tower_game_lib::models::mind_graph::ActionPhysicalOutcome;
            for target in ["tim", "student-a", "student-b"] {
                act(
                    world,
                    runner,
                    "teacher-wenger",
                    Some(target),
                    "introduce-uniform",
                    1,
                );
                act(
                    world,
                    runner,
                    "teacher-wenger",
                    Some(target),
                    "teach-gesture",
                    1,
                );
                act(
                    world,
                    runner,
                    "teacher-wenger",
                    Some(target),
                    "enforce-discipline",
                    1,
                );
                for (command, posture) in [
                    (
                        "request-sit",
                        intention_tower_game_lib::models::scene::CharacterPosture::Sitting,
                    ),
                    (
                        "request-stand",
                        intention_tower_game_lib::models::scene::CharacterPosture::Standing,
                    ),
                ] {
                    act(world, runner, "teacher-wenger", Some(target), command, 1);
                    for _ in 0..3 {
                        runner.tick(world, 0.5);
                    }
                    assert_eq!(world.character_postures[target], posture);
                    assert!(world.characters[target].mind_graph.action_episodes.iter().any(|episode|
                        episode.stimulus.as_ref().is_some_and(|receipt| receipt.emitter_id.as_deref() == Some("teacher-wenger"))
                        && matches!(episode.physical_outcome.as_ref(), Some(intention_tower_game_lib::models::mind_graph::ActionPhysicalOutcome::ActorPosture { from, to }) if from != to && *to == posture)
                    ), "{target}: posture needs genuine instructed motor evidence");
                    // A follows the same instructions, but gets no approval for either response.
                    if target == "student-a" {
                        continue;
                    }
                    let loneliness_before = world.characters[target].mind_graph.nodes
                        [&format!("{target}-loneliness")]
                        .value;
                    let value_deficit_before = world.characters[target].mind_graph.nodes
                        [&format!("{target}-value-deficit")]
                        .value;
                    act(
                        world,
                        runner,
                        "teacher-wenger",
                        Some(target),
                        "give-approval",
                        1,
                    );
                    let graph = &world.characters[target].mind_graph;
                    assert!(graph.action_episodes.iter().any(|episode|
                        episode.reward_consumed_at.is_some() && episode.rewarded_at.is_some()
                        && episode.reinforcement_dopamine_spent > 0.0
                        && matches!(episode.physical_outcome.as_ref(), Some(intention_tower_game_lib::models::mind_graph::ActionPhysicalOutcome::ActorPosture { from, to }) if from != to && *to == posture)
                    ), "{target}: approval must pay reinforcement to the actual instructed response");
                    assert!(
                        graph.nodes[&format!("{target}-loneliness")].value < loneliness_before,
                        "{target}: approval must relieve belonging deficit"
                    );
                    assert!(
                        graph.nodes[&format!("{target}-value-deficit")].value
                            < value_deficit_before,
                        "{target}: approval must relieve value deficit"
                    );
                }
            }
            act(world, runner, "outsider", None, "voice-dissent", 1);
            for _ in 0..8 {
                runner.tick(world, 0.5);
            }
            assert!(
                world.characters["outsider"].mind_graph.nodes["outsider-loneliness"].value >= 0.3,
                "the-wave: actual exclusion must increase the living outsider's deficit"
            );
            for member in ["tim", "student-b"] {
                assert!(world.characters[member].mind_graph.action_episodes.iter().any(|episode|
                    episode.action_schema_id == "it:concept/exclude-outsider"
                    && episode.stimulus.as_ref().is_some_and(|cue| cue.emitter_id.as_deref() == Some("outsider")
                        && cue.observation_schema_id == "it:concept/group-dissent")
                    && matches!(episode.physical_outcome.as_ref(),
                        Some(intention_tower_game_lib::models::mind_graph::ActionPhysicalOutcome::SocialExclusion {
                            target_character_id, group_id, target_need_schema_id, from, to,
                            learned_identity_instance_id, social_edge_id, social_dopamine_spent
                        }) if target_character_id == "outsider" && group_id == "the-wave"
                            && target_need_schema_id == "it:concept/loneliness" && to - from >= 0.1
                            && !learned_identity_instance_id.is_empty() && !social_edge_id.is_empty()
                            && *social_dopamine_spent > 0.0)
                ), "{member}: exclusion must leave target-specific paid identity evidence");
            }
            act(world, runner, "teacher-wenger", None, "dismiss-wave", 1);
            let dismissal_tick = world.tick;
            assert_eq!(world.progress.status, LevelStatus::InProgress);
            for _ in 0..12 {
                runner.tick(world, 0.5);
                if world.progress.status == LevelStatus::Won {
                    break;
                }
            }
            for member in ["tim", "student-b"] {
                let graph = &world.characters[member].mind_graph;
                assert!(graph.action_episodes.iter().any(|episode|
                    episode.action_schema_id == "it:concept/keep-group-gesture"
                    && episode.autonomous && episode.stimulus.is_none()
                    && matches!(&episode.physical_outcome, Some(ActionPhysicalOutcome::KeptGroupGesture {
                        group_id, dismissed_at, learned_identity_instance_id, social_edge_id, social_dopamine_spent
                    }) if group_id == "the-wave" && *dismissed_at == dismissal_tick && episode.executed_at > *dismissed_at
                        && graph.nodes.contains_key(learned_identity_instance_id) && graph.edges.contains_key(social_edge_id)
                        && *social_dopamine_spent > 0.0)
                ), "{member}: an unprompted gesture needs the student's own paid identity evidence");
            }
            for nonparticipant in ["student-a", "outsider", "teacher-wenger"] {
                assert!(!world.characters[nonparticipant].mind_graph.action_episodes.iter().any(|e|
                    matches!(e.physical_outcome, Some(ActionPhysicalOutcome::KeptGroupGesture { .. }))
                ), "{nonparticipant}: no paid identity learning, no gesture");
            }
        }
        "trigger-addiction" => {
            trigger_story_route(world, runner);
        }
        "water-is-poison" => {
            use intention_tower_game_lib::models::mind_graph::ActionPhysicalOutcome;
            use intention_tower_game_lib::models::mind_node::OfferedItemDecision;
            let mut baseline = load_level_from_path(&levels_dir().join("water-is-poison")).unwrap();
            runner.tick(&mut baseline, 0.5);
            act(&mut baseline, runner, "hines", Some("subject"), "offer-water", 1);
            runner.tick(&mut baseline, 0.5);
            assert!(baseline.characters["subject"].mind_graph.action_episodes.iter().any(|episode|
                matches!(&episode.physical_outcome, Some(ActionPhysicalOutcome::OfferedItem { decision: OfferedItemDecision::Consume, .. }))), "episodes: {:?}", baseline.characters["subject"].mind_graph.action_episodes);
            act(
                world,
                runner,
                "hines",
                Some("subject"),
                "activate-mind-stamp",
                1,
            );
            act(world, runner, "hines", Some("subject"), "offer-water", 1);
            runner.tick(world, 0.5);
            assert!(world.characters["subject"].mind_graph.action_episodes.iter().any(|episode|
                matches!(&episode.physical_outcome, Some(ActionPhysicalOutcome::OfferedItem { decision: OfferedItemDecision::Decline, quantity_before, quantity_after, need_before, need_after, .. }) if quantity_before == quantity_after && need_before == need_after)));
            act(world, runner, "hines", Some("subject"), "offer-wet-bread", 1);
            runner.tick(world, 0.5);
            act(world, runner, "hines", None, "dry-bread", 1);
            let thirst_before = world.characters["subject"].mind_graph.nodes.values().find(|n| n.schema_id == "it:concept/thirst").unwrap().value;
            act(world, runner, "hines", Some("subject"), "offer-dry-food", 1);
            let thirst_after = world.characters["subject"].mind_graph.nodes.values().find(|n| n.schema_id == "it:concept/thirst").unwrap().value;
            assert!(thirst_after >= thirst_before, "dry food must not relieve thirst");
            act(
                world,
                runner,
                "hines",
                Some("subject"),
                "attempt-rational-persuasion",
                7,
            );
            act(world, runner, "hines", Some("subject"), "offer-water", 1);
            act(
                world,
                runner,
                "hines",
                Some("subject"),
                "observe-conflict",
                1,
            );
            act(world, runner, "hines", None, "self-mind-stamp", 1);
            act(world, runner, "hines", None, "self-drink-water", 1);
            for _ in 0..3 { runner.tick(world, 0.5); }
        }
        unknown => panic!("no play scenario for {unknown}"),
    }
}

fn ink_refill_route(world: &mut WorldState, runner: &SimulationRunner) {
    use intention_tower_game_lib::models::{mind_graph::ActionPhysicalOutcome, scene::CharacterPosture};
    const MAKER: &str = "magic-merchant";
    const INK: &str = "magic-product";
    let stock = |w: &WorldState| w.economy.assets[INK].supply;
    let held = |w: &WorldState, who: &str| w.economy.holdings[who].get(INK).copied().unwrap_or(0.0);
    let objective = |w: &WorldState, id: &str| w.progress.objectives.iter().any(|o| o.objective_id == id && o.completed);
    assert_eq!((stock(world), world.economy.accounts[MAKER]), (0.0, 8.0));
    act(world, runner, MAKER, None, "craft-product", 1);
    assert_eq!((stock(world), world.economy.accounts[MAKER]), (2.0, 4.0));
    // A neutral notice, two bottles and enough money are not reasons to buy.
    act(world, runner, MAKER, None, "open-refill-counter", 1);
    for _ in 0..4 { runner.tick(world, 0.5); }
    assert!(world.economy.transactions.is_empty());
    for buyer in ["citizen-1", "citizen-2"] {
        act(world, runner, MAKER, Some(buyer), "cast-magic-ad", 1);
    }
    for _ in 0..48 {
        if objective(world, "ink-first-use") { break; }
        runner.tick(world, 0.5);
    }
    assert!(objective(world, "ink-first-use"));
    assert_eq!((stock(world), world.economy.transactions.len(), world.economy.accounts[MAKER]), (0.0, 2, 28.0));
    for (buyer, shelf_x, desk_x) in [("citizen-1", 355.0, 595.0), ("citizen-2", 465.0, 705.0)] {
        let person = &world.characters[buyer];
        let history = &person.mind_graph.action_episodes;
        let paid = history.iter().find(|e| matches!(&e.physical_outcome,
            Some(ActionPhysicalOutcome::PurchaseProduct { item_id, total_price, .. }) if item_id == INK && *total_price == 12.0)).unwrap();
        let used = history.iter().find(|e| matches!(&e.physical_outcome,
            Some(ActionPhysicalOutcome::UsedProduct { item_id, purchased_at, quantity_before, quantity_after })
                if item_id == INK && *purchased_at == paid.executed_at && *quantity_before == 1.0 && *quantity_after == 0.0)).unwrap();
        assert!(paid.executed_at < used.executed_at);
        assert_eq!(paid.choice_arrival.as_ref().unwrap().x, shelf_x);
        assert_eq!(used.choice_arrival.as_ref().unwrap().x, desk_x);
        assert_eq!(world.character_postures[buyer], CharacterPosture::Sitting);
        assert_eq!(held(world, buyer), 0.0);
    }
    act(world, runner, MAKER, Some("citizen-1"), "enhance-brand", 1);
    act(world, runner, MAKER, None, "shutter-ad", 1);
    act(world, runner, MAKER, None, "craft-product", 1);
    for _ in 0..4 { runner.tick(world, 0.5); }
    assert_eq!(world.economy.transactions.len(), 2, "a seal and restock alone are not a refill");
    act(world, runner, MAKER, None, "open-refill-counter", 1);
    for _ in 0..40 {
        if world.progress.status != LevelStatus::InProgress { break; }
        runner.tick(world, 0.5);
    }
    assert_eq!(world.progress.status, LevelStatus::Won);
    let a = &world.economy.accounts;
    assert_eq!((a[MAKER], a["citizen-1"], a["citizen-2"], a["citizen-3"]), (36.0, 4.0, 18.0, 26.0));
    assert_eq!((stock(world), held(world, "citizen-1"), held(world, "citizen-2"), held(world, "citizen-3")),
        (1.0, 1.0, 0.0, 0.0));
    let trades = &world.economy.transactions;
    assert_eq!(trades.len(), 3);
    assert_eq!(trades[2].buyer_id, "citizen-1");
    assert_eq!(world.characters["citizen-1"].position.x, 355.0);
    assert_eq!(world.characters["citizen-2"].position.x, 705.0, "the solvent unbranded customer stays at the desk");
    assert_eq!(world.characters["citizen-3"].position.x, 235.0);
}

fn lantern_guild_route(world: &mut WorldState, runner: &SimulationRunner) {
    let respond = |w: &mut WorldState, pupil: &str, command: &str, expected: &str, marker: &str, x: f64| {
        let before = w.characters[pupil].mind_graph.action_episodes.len();
        act(w, runner, "ideologue", Some(pupil), command, 1);
        for _ in 0..32 {
            if w.characters[pupil].mind_graph.action_episodes.len() > before { break; }
            runner.tick(w, 0.5);
        }
        let who = &w.characters[pupil];
        let episodes = &who.mind_graph.action_episodes;
        assert_eq!(episodes.len(), before + 1, "{pupil} did not settle {command} once");
        let answer = episodes.last().unwrap();
        assert_eq!(answer.action_schema_id, expected, "unexpected answer from {pupil}");
        let arrival = answer.choice_arrival.as_ref().expect("pupil should reach the actual station");
        assert_eq!(arrival.item_id, marker);
        assert_eq!((arrival.x, arrival.y), (x, 300.0));
        assert_eq!((who.position.x, who.position.y), (x, 300.0));
        assert_eq!(answer.lamp_trial_id.is_some(), command == "try-lamp");
    };
    let ask = |w: &mut WorldState, check_book: bool| {
        let (answer, station, x) = if check_book { ("it:concept/check-notebook", "raw-notebook", 650.0) }
            else { ("it:concept/repeat-lineage-rule", "guild-lectern", 220.0) };
        respond(w, "believer", "ask-guild-question", answer, station, x);
    };
    let test = |w: &mut WorldState, pupil: &str, x: f64| {
        respond(w, pupil, "try-lamp", "it:concept/test-lamp", "lamp-bench", x);
    };
    let rule_weight = |w: &WorldState| w.characters["believer"].mind_graph.edges["lineage-to-repeat"].weight;
    act(world, runner, "ideologue", Some("skeptic"), "preach", 1);
    assert!(world.lamp_lab.as_ref().unwrap().trials.is_empty(), "a creed is not evidence");
    ask(world, false);
    let before = rule_weight(world);
    act(world, runner, "ideologue", None, "fit-restored-plate", 1);
    test(world, "believer", 390.0);
    act(world, runner, "ideologue", None, "fit-worn-plate", 1);
    test(world, "skeptic", 480.0);
    let lab = world.lamp_lab.as_ref().unwrap();
    assert_eq!(lab.trials.iter().map(|r| r.marks).collect::<Vec<_>>(), [4, 2]);
    assert!(lab.comparisons.is_empty(), "different plates cannot establish a lineage comparison");
    assert_eq!(rule_weight(world), before);
    ask(world, false);
    test(world, "believer", 390.0);
    let lab = world.lamp_lab.as_ref().unwrap();
    assert_eq!(lab.trials.iter().map(|r| r.marks).collect::<Vec<_>>(), [4, 2, 2]);
    assert_eq!(lab.comparisons.len(), 1);
    assert!((before - rule_weight(world) - 0.55).abs() < 1e-9);
    assert_eq!(world.progress.status, LevelStatus::InProgress, "recording a counterexample is not an answer");
    ask(world, true);
    assert_eq!(world.progress.status, LevelStatus::Won);
}

fn court_recess_route(world: &mut WorldState, runner: &SimulationRunner) {
    use intention_tower_game_lib::models::mind_graph::ActionPhysicalOutcome;
    use intention_tower_game_lib::models::scene::CharacterPosture;

    let ask = |world: &mut WorldState, expected: &str| {
        let before = world.characters["minister"].mind_graph.action_episodes.len();
        let start_stamina = world.characters["minister"].mind_graph.resource_value("it:concept/stamina");
        let mut previous_x = world.characters["minister"].position.x;
        act(world, runner, "king", Some("minister"), "ask-court-recess", 1);
        for _ in 0..32 {
            let x = world.characters["minister"].position.x;
            assert!((x - previous_x).abs() <= 40.0, "the minister must walk to his answer");
            if world.characters["minister"].mind_graph.action_episodes.len() > before {
                break;
            }
            assert_eq!(world.characters["minister"].mind_graph.resource_value("it:concept/stamina"),
                start_stamina, "there is no charge while still approaching");
            previous_x = x;
            runner.tick(world, 0.5);
        }
        let episodes = &world.characters["minister"].mind_graph.action_episodes;
        assert_eq!(episodes.len(), before + 1, "the minister answers each fresh question once");
        let answer = episodes.last().unwrap();
        assert_eq!(answer.action_schema_id, expected);
        assert!(matches!(answer.physical_outcome, Some(ActionPhysicalOutcome::Choice)));
        let cue = answer.stimulus.as_ref().unwrap();
        assert_eq!(cue.observation_schema_id, "it:concept/court-recess");
        assert_eq!(cue.emitter_id.as_deref(), Some("king"));
        let (marker, posture) = match expected {
            "it:concept/rest-in-shade" => ("shaded-walk", CharacterPosture::Sitting),
            "it:concept/keep-ceremony" => ("court", CharacterPosture::Standing),
            _ => unreachable!(),
        };
        let minister = &world.characters["minister"];
        let king = &world.characters["king"];
        assert_eq!((minister.position.x, minister.position.y), (world.items[marker].position.x, 300.0));
        assert_eq!(world.character_postures["minister"], posture);
        let arrival = answer.choice_arrival.as_ref().expect("this answer requires a real arrival");
        assert_eq!(arrival.item_id, marker);
        assert_eq!((arrival.x, arrival.y, arrival.posture), (minister.position.x, minister.position.y, posture));
        assert_eq!((king.position.x, king.position.y), (245.0, 300.0));
        assert_eq!(world.character_postures["king"], CharacterPosture::Standing);
    };
    let stamina = |world: &WorldState, who: &str| {
        world.characters[who].mind_graph.resource_value("it:concept/stamina")
    };
    ask(world, "it:concept/rest-in-shade");
    act(world, runner, "king", Some("minister"), "offer-place-of-honour", 1);
    assert_eq!(stamina(world, "minister"), 1.0, "a public offer costs no stamina");
    // The same genuine state can lead to a recess without experiencing the cost.
    let mut safe = world.clone();
    ask(world, "it:concept/keep-ceremony");
    let stay = world.characters["minister"].mind_graph.action_episodes.last().unwrap();
    let cost = stay.choice_cost.as_ref().unwrap();
    assert_eq!(cost.resource_schema_id, "it:concept/stamina");
    assert_eq!((cost.before, cost.after), (1.0, 0.8));
    assert!(stay.choice_inputs.iter().any(|i| i.observation_schema_id == "it:concept/public-honour"));
    for (branch, remaining) in [(world, 0.8), (&mut safe, 1.0)] {
        assert_eq!(stamina(branch, "minister"), remaining);
        act(branch, runner, "king", Some("minister"), "release-from-duty", 1);
        assert_eq!(branch.progress.status, LevelStatus::InProgress, "permission is not an answer");
        ask(branch, "it:concept/rest-in-shade");
        let rest = branch.characters["minister"].mind_graph.action_episodes.last().unwrap();
        assert!(rest.choice_cost.is_none());
        assert!(rest.choice_inputs.iter().any(|i| i.observation_schema_id == "it:concept/release-from-duty"));
        assert_eq!(branch.progress.status, LevelStatus::Won);
        assert_eq!(stamina(branch, "minister"), remaining);
        assert_eq!(stamina(branch, "king"), 1.0);
    }
}

fn crowd_market_route(world: &mut WorldState, runner: &SimulationRunner) {
    use intention_tower_game_lib::models::mind_graph::ActionPhysicalOutcome;

    const OWNER: &str = "player-capitalist";
    const PRODUCT: &str = "product";
    let opening = world.economy.accounts.clone();
    assert_eq!(opening[OWNER], 18.0);
    assert_eq!(world.economy.assets[PRODUCT].supply, 0.0);
    assert_eq!(world.characters.len(), 11);
    act(world, runner, OWNER, None, "place-billboard", 1);
    assert_eq!(world.economy.assets[PRODUCT].demand, 5.0);
    assert!(world.economy.transactions.is_empty());

    let walk_to = |world: &mut WorldState, x: f64| {
        for _ in 0..64 {
            let dx = x - world.characters[OWNER].position.x;
            if dx.abs() < 0.001 {
                return;
            }
            intention_tower_game_lib::movement::move_character(world, OWNER, dx.clamp(-40.0, 40.0), 0.0).unwrap();
        }
        panic!("owner could not reach x={x}");
    };
    walk_to(world, 850.0);
    assert_eq!(world.character_rooms[OWNER], "riverside");
    runner.tick(world, 0.5);
    assert_eq!(world.economy.assets[PRODUCT].demand, 5.0, "local demand does not travel with the owner");
    let open = world.command_defs.iter().find(|c| c.command_id == "build-factory").unwrap();
    assert!(!command_available(open, OWNER, None, world));
    walk_to(world, 755.0);
    assert_eq!(world.character_rooms[OWNER], "market-street");
    act(world, runner, OWNER, None, "build-factory", 1);
    assert_eq!(world.economy.accounts[OWNER], 10.0);
    assert_eq!(world.economy.assets[PRODUCT].supply, 0.0);
    assert!(world.economy.transactions.is_empty());
    act(world, runner, OWNER, None, "produce-batch", 1);
    for _ in 0..20 {
        if world.progress.status != LevelStatus::InProgress {
            break;
        }
        runner.tick(world, 0.5);
    }
    assert_eq!(world.economy.markets[PRODUCT].units_produced, 5);
    assert_eq!(world.economy.markets[PRODUCT].costs_incurred, 18.0);
    assert_eq!(world.economy.transactions.len(), 5);
    assert_eq!(world.economy.accounts[OWNER] - opening[OWNER], 22.0);
    assert_eq!(world.economy.assets[PRODUCT].supply, 0.0);
    for (id, c) in &world.characters {
        if id == OWNER {
            continue;
        }
        let local = world.character_rooms[id] == "market-street";
        assert_eq!(world.economy.accounts[id], opening[id] - if local { 8.0 } else { 0.0 });
        let bought = c.mind_graph.action_episodes.iter().filter(|e| e.autonomous && matches!(
            &e.physical_outcome, Some(ActionPhysicalOutcome::PurchaseProduct { item_id, seller_id, .. })
                if item_id == PRODUCT && seller_id == OWNER
        )).count();
        assert_eq!(bought, usize::from(local), "{id}: only neighbors who saw the advert buy");
        if !local {
            assert!(c.mind_graph.find_by_schema("it:concept/desire-for-product").is_none());
        }
    }
}

#[test]
fn every_shipped_level_has_a_verified_winning_route() {
    let root = levels_dir();
    let mut level_paths: Vec<PathBuf> = std::fs::read_dir(&root)
        .expect("read levels directory")
        .filter_map(Result::ok)
        .map(|entry| entry.path())
        .filter(|path| path.is_dir())
        .collect();
    level_paths.sort();
    assert_eq!(
        level_paths.len(),
        21,
        "the scenario suite must cover every shipped level"
    );

    let mut failures = Vec::new();
    for path in level_paths {
        if let Err(error) = std::panic::catch_unwind(|| play_and_assert_won(&path)) {
            let details = error
                .downcast_ref::<String>()
                .map(String::as_str)
                .or_else(|| error.downcast_ref::<&str>().copied())
                .unwrap_or("non-string panic");
            failures.push(format!("{}: {details}", path.display()));
        }
    }
    assert!(
        failures.is_empty(),
        "{} level routes failed:\n{}",
        failures.len(),
        failures.join("\n")
    );
}

fn teen_invitation(world: &mut WorldState, runner: &SimulationRunner) -> String {
    let before = world.characters["addict-teen"].mind_graph.action_episodes.len();
    act(world, runner, "real-friend", Some("addict-teen"), "game-invitation", 1);
    for _ in 0..4 {
        if world.characters["addict-teen"].mind_graph.action_episodes.len() > before { break; }
        runner.tick(world, 0.5);
    }
    let graph = &world.characters["addict-teen"].mind_graph;
    assert_eq!(graph.action_episodes.len(), before + 1, "one invitation must settle exactly one competing action");
    let chosen = graph.action_episodes.last().unwrap().action_schema_id.clone();
    for _ in 0..3 { runner.tick(world, 0.5); }
    assert_eq!(world.characters["addict-teen"].mind_graph.action_episodes.len(), before + 1,
        "the losing option cannot act on the same already-settled opportunity");
    chosen
}

fn trigger_story_route(world: &mut WorldState, runner: &SimulationRunner) {
    let target = Some("enemy-target");
    let root = world.characters["enemy-target"].position.clone();
    act(world, runner, "player-agent", target, "present-story-token", 1);
    for _ in 0..3 { runner.tick(world, 0.5); }
    assert!(world.characters["enemy-target"].mind_graph.action_episodes.iter()
        .any(|e| e.action_schema_id == "it:concept/guard-post" && e.stimulus.is_some()));
    assert!(world.layered_world["enemy-target"].stack.is_empty());
    act(world, runner, "player-agent", target, "cast-game-meme", 1);
    assert!(world.layered_world["enemy-target"].stack.is_empty(), "meaning edits do not fabricate an action or layer entry");
    act(world, runner, "player-agent", target, "present-story-token", 1);
    for _ in 0..3 { runner.tick(world, 0.5); }
    let state = &world.layered_world["enemy-target"];
    assert_eq!(state.stack.len(), 1);
    assert_eq!(state.stack[0].position.x, root.x);
    assert_eq!(state.stack[0].position.y, root.y);
    assert_eq!(state.stack[0].room_id, "base-board");
    assert_eq!(world.character_rooms["enemy-target"], "game-story");
    assert_eq!(world.character_rooms["player-agent"], "base-board");
    assert!(intention_tower_game_lib::layered_world::narrative_immersion(world, "enemy-target", "it:concept/play-game"));
    let before = world.characters["enemy-target"].mind_graph.action_episodes.len();
    for _ in 0..15 { runner.tick(world, 0.5); }
    assert_eq!(world.characters["enemy-target"].mind_graph.action_episodes.len(), before,
        "a consciousness in the story cannot execute its root guard action");
    let mut wrong_layer = world.clone();
    wrong_layer.scene.layered_world.as_mut().unwrap().contexts[0].entry_item_id = Some("story-token".into());
    wrong_layer.characters.get_mut("player-agent").unwrap().position.x = 405.0;
    intention_tower_game_lib::layered_world::apply(&mut wrong_layer, "player-agent", None,
        &intention_tower_game_lib::models::commands::CommandEffect::EnterLayer).unwrap();
    assert!(intention_tower_game_lib::layered_world::erase_board_piece(&mut wrong_layer,
        "player-agent", "enemy-target", "it:concept/play-game").is_err());
    assert!(world.layered_world["enemy-target"].board_piece_erased_at.is_none());
    act(world, runner, "player-agent", target, "erase-board-piece", 1);
    assert_eq!(world.characters["enemy-target"].mind_graph.find_by_schema("it:concept/health").unwrap().value, 0.0);
    assert!(world.layered_world["enemy-target"].board_piece_erased_at.is_some());
    assert_eq!(world.progress.status, LevelStatus::Won);
    intention_tower_game_lib::layered_world::validate_world(world).unwrap();
}

#[test]
fn trigger_story_requires_actual_target_immersion_before_board_erasure() {
    let mut world = load_level_from_path(&levels_dir().join("trigger-addiction")).unwrap();
    let runner = SimulationRunner::new();
    for (actor, target) in [("player-agent", "enemy-target"), ("player-agent", "player-agent"), ("enemy-target", "player-agent")] {
        let effects = world.command_defs.iter().find(|c| c.command_id == "erase-board-piece").unwrap().effect_templates.clone();
        world.pending_commands.push(CommandDTO { command_id: "erase-board-piece".into(), actor_id: actor.into(), target_id: Some(target.into()), effects });
        let events = runner.tick(&mut world, 0.5);
        assert!(events.iter().any(|e| matches!(e, WorldEvent::CommandRejected { command_id, .. } if command_id == "erase-board-piece")));
        assert_eq!(world.characters["enemy-target"].mind_graph.find_by_schema("it:concept/health").unwrap().value, 1.0);
        assert!(world.layered_world["enemy-target"].board_piece_erased_at.is_none());
    }
    trigger_story_route(&mut world, &runner);
}

fn teen_choice_route(world: &mut WorldState, runner: &SimulationRunner) -> WorldState {
    let target = Some("addict-teen");
    for id in ["cut-game-connection", "build-real-meaning"] {
        let command = world.command_defs.iter().find(|c| c.command_id == id).unwrap();
        assert!(!command_available(command, "real-friend", target, world), "baseline must precede intervention");
    }
    assert_eq!(teen_invitation(world, runner), "it:concept/play-game");
    let count = world.characters["addict-teen"].mind_graph.action_episodes.len();
    for _ in 0..20 { runner.tick(world, 0.5); }
    assert_eq!(world.characters["addict-teen"].mind_graph.action_episodes.len(), count);
    assert_eq!(teen_invitation(world, runner), "it:concept/play-game", "waiting and invitations alone do not repair the reward loop");
    act(world, runner, "real-friend", target, "show-real-world", 1);
    act(world, runner, "real-friend", target, "build-real-meaning", 2);
    assert_eq!(teen_invitation(world, runner), "it:concept/play-game", "strong old reward still wins competition");
    act(world, runner, "real-friend", target, "cut-game-connection", 2);
    assert_eq!(world.progress.status, LevelStatus::InProgress, "graph editing is not acting");
    assert_eq!(teen_invitation(world, runner), "it:concept/real-study");
    assert_eq!(world.progress.status, LevelStatus::InProgress);
    assert_eq!(teen_invitation(world, runner), "it:concept/real-study");
    assert_eq!(world.progress.status, LevelStatus::InProgress, "one repeated opportunity is not two");
    let checkpoint = world.clone();
    assert_eq!(teen_invitation(world, runner), "it:concept/real-study");
    assert_eq!(world.progress.status, LevelStatus::Won);
    checkpoint
}

#[test]
fn teen_choice_requires_real_competition_and_independent_stability() {
    let mut world = load_level_from_path(&levels_dir().join("internet-addict")).unwrap();
    let graph = &world.characters["addict-teen"].mind_graph;
    assert_eq!(graph.nodes.values().filter(|n| n.is_virtual).count(), 4);
    assert!(!graph.nodes["teen-play-game"].is_virtual, "clicking a mouse is a real physical activity");
    let runner = SimulationRunner::new();
    let mut interrupted = teen_choice_route(&mut world, &runner);
    // Restore the old reward relation as an adversarial graph input, then let
    // the normal opportunity competition actually execute the relapse.
    interrupted.characters.get_mut("addict-teen").unwrap().mind_graph.edges
        .get_mut("game-rank-to-play-game").unwrap().weight = 0.9;
    assert_eq!(teen_invitation(&mut interrupted, &runner), "it:concept/play-game");
    assert_eq!(interrupted.progress.status, LevelStatus::InProgress);
    act(&mut interrupted, &runner, "real-friend", Some("addict-teen"), "cut-game-connection", 2);
    for _ in 0..2 {
        assert_eq!(teen_invitation(&mut interrupted, &runner), "it:concept/real-study");
        assert_eq!(interrupted.progress.status, LevelStatus::InProgress,
            "reality choices before the actual relapse cannot complete the new streak");
    }
    assert_eq!(teen_invitation(&mut interrupted, &runner), "it:concept/real-study");
    assert_eq!(interrupted.progress.status, LevelStatus::Won);
}

#[test]
fn billi_previous_win_continues_to_real_two_need_victory() {
    let prior: WorldState = serde_json::from_str(include_str!("fixtures/billi-f58a20a-won.json")).unwrap();
    let start_tick = prior.tick;
    let old_edges = prior.characters["cat-billi"].mind_graph.edges.clone();
    let authored = load_level_from_path(&levels_dir().join("smart-cat")).unwrap();
    let mut world = intention_tower_game_lib::save_slots::prepare_restored_world_with_authoring(prior, Some(authored)).unwrap();
    for (id, edge) in &old_edges {
        assert_eq!(world.characters["cat-billi"].mind_graph.edges[id].weight, edge.weight);
    }
    let runner = SimulationRunner::new();
    play_scenario("smart-cat", &mut world, &runner);
    assert_eq!(world.progress.status, LevelStatus::Won);
    for id in ["verify-cat-action", "verify-catnip-choice"] {
        assert!(world.progress.objectives.iter().find(|o| o.objective_id == id).unwrap().completed);
    }
    eprintln!("Billi migrated victory: tick {start_tick} -> {}; retained {} old learned edges", world.tick, old_edges.len());
}

fn play_and_assert_won(path: &Path) {
    let level_id = path
        .file_name()
        .and_then(|name| name.to_str())
        .expect("valid level directory name");
    let mut world = load_level_from_path(path).unwrap_or_else(|error| {
        panic!("failed loading {level_id}: {error}");
    });
    assert_eq!(world.level_id, level_id);
    assert!(
        !world.progress.objectives.is_empty(),
        "{level_id} has no objectives"
    );
    assert!(world
        .progress
        .objectives
        .iter()
        .all(|objective| objective.required));

    let runner = SimulationRunner::new();
    play_scenario(level_id, &mut world, &runner);

    let incomplete: Vec<&str> = world
        .progress
        .objectives
        .iter()
        .filter(|objective| !objective.completed)
        .map(|objective| objective.objective_id.as_str())
        .collect();
    assert_eq!(
        world.progress.status,
        LevelStatus::Won,
        "{level_id} did not reach Won; incomplete={incomplete:?}, counts={:?}",
        world.progress.command_counts
    );
    assert!(world.progress.completed_at_tick.is_some());
    eprintln!("verified {level_id} in {} ticks", world.tick);
}
