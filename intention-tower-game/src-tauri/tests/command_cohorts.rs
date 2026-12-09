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
fn refill_needs_a_live_funded_opportunity_and_personal_binding_at_arrival() {
    use intention_tower_game_lib::models::mind_node::Polarity;
    const ITEM: &str = "magic-product";
    let mut w = load("consumerism-magic");
    let runner = SimulationRunner::new();
    let act = |w: &mut WorldState, cmd, target| execute_as(w, "magic-merchant", cmd, target);
    let wait = |w: &mut WorldState, ticks| {
        for _ in 0..ticks {
            runner.tick(w, 0.5);
        }
    };
    let stall = |w: &WorldState| w.economy.markets[ITEM].units_produced;
    let light = |w: &WorldState| {
        w.economy.markets[ITEM]
            .refill
            .as_ref()
            .unwrap()
            .ad_lit_until
    };
    let opening = w
        .command_defs
        .iter()
        .find(|d| d.command_id == "open-refill-counter")
        .unwrap()
        .clone();
    assert_eq!(light(&w), None);
    act(&mut w, "cast-magic-ad", "magic-merchant");
    assert_eq!(light(&w), None, "a rejected advert never lit the sign");
    let wallet = w.economy.accounts["citizen-3"];
    act(&mut w, "craft-product", "");
    assert_eq!(stall(&w), 2);
    w.economy.accounts.insert("citizen-3".into(), 11.);
    act(&mut w, "cast-magic-ad", "citizen-3");
    assert_eq!(light(&w), Some(w.tick + 30));
    let mut forgot = w.clone();
    let graph = &mut forgot.characters.get_mut("citizen-3").unwrap().mind_graph;
    let cue = graph
        .find_by_schema("it:concept/see-magic-ad")
        .unwrap()
        .instance_id
        .clone();
    graph.remove_node(&cue);
    wait(&mut forgot, 29);
    assert!(
        !command_available(&opening, "magic-merchant", None, &forgot),
        "losing the only personal advert early does not turn the physical sign off"
    );
    wait(&mut forgot, 1);
    assert!(
        command_available(&opening, "magic-merchant", None, &forgot),
        "the sign expires exactly at its deadline"
    );
    wait(&mut w, 32); // Can't afford the advertised 12; funds arrive after it expires.
    w.economy.accounts.insert("citizen-3".into(), wallet);
    wait(&mut w, 3);
    assert!(w.economy.transactions.is_empty());
    act(&mut w, "cast-magic-ad", "citizen-3");
    for _ in 0..5 {
        if w.characters["citizen-3"].position.x != 235. {
            break;
        }
        runner.tick(&mut w, 0.5);
    }
    let halfway = w.characters["citizen-3"].position.x;
    assert!(halfway > 235. && halfway < 410., "walker at {halfway}");
    act(&mut w, "shutter-ad", "");
    assert_eq!(light(&w), None);
    wait(&mut w, 8);
    assert_eq!(w.characters["citizen-3"].position.x, halfway);
    assert_eq!(w.economy.accounts["citizen-3"], wallet);
    assert!(w.economy.transactions.is_empty());

    // A valid uneven legacy wallet book: the first two trialists need not
    // be the two people who can actually compare a second checkout.
    let mut uneven = w.clone();
    for (id, cash) in [("citizen-1", 23.), ("citizen-2", 24.), ("citizen-3", 24.)] {
        uneven.economy.accounts.insert(id.into(), cash);
    }
    for shop in [&mut w, &mut uneven] {
        for id in ["citizen-3", "citizen-1"] {
            act(shop, "cast-magic-ad", id);
            wait(shop, 16);
        }
    }
    let seal = uneven
        .command_defs
        .iter()
        .find(|d| d.command_id == "enhance-brand")
        .unwrap()
        .clone();
    let offer = |shop: &WorldState, id| command_available(&seal, "magic-merchant", Some(id), shop);
    for id in ["citizen-1", "citizen-3"] {
        assert!(!offer(&uneven, id)); // one cannot pay; the other has no solvent control yet
        assert!(act(&mut uneven, "enhance-brand", id)
            .iter()
            .any(|e| matches!(e, WorldEvent::CommandRejected { .. })));
    }
    act(&mut uneven, "craft-product", "");
    act(&mut uneven, "cast-magic-ad", "citizen-2");
    wait(&mut uneven, 16);
    assert!(!offer(&uneven, "citizen-1"));
    assert!(offer(&uneven, "citizen-2") && offer(&uneven, "citizen-3"));
    act(&mut uneven, "enhance-brand", "citizen-2");
    act(&mut uneven, "shutter-ad", "");
    act(&mut uneven, "open-refill-counter", "");
    wait(&mut uneven, 16);
    assert!(uneven.progress.objectives.iter().all(|o| o.completed));
    assert_eq!(uneven.economy.accounts["citizen-1"], 11.);
    assert_eq!(uneven.economy.accounts["citizen-2"], 0.);
    assert_eq!(uneven.economy.accounts["citizen-3"], 12.);
    assert_eq!(w.economy.transactions.len(), 2);
    act(&mut w, "enhance-brand", "citizen-3");
    act(&mut w, "shutter-ad", "");
    act(&mut w, "open-refill-counter", "");
    assert_eq!(
        w.economy.markets[ITEM]
            .refill
            .as_ref()
            .unwrap()
            .last_opening
            .as_ref()
            .unwrap()
            .available_units,
        0.
    );
    act(&mut w, "craft-product", "");
    wait(&mut w, 10);
    assert_eq!(
        w.economy.transactions.len(),
        2,
        "stocking is not a fresh opportunity"
    );
    // The third solvent customer may still try a refill at the advertised price.
    act(&mut w, "cast-magic-ad", "citizen-2");
    assert_eq!(
        light(&w),
        Some(w.tick + 30),
        "a fresh delivery relights the shuttered billboard"
    );
    wait(&mut w, 16);
    assert_eq!(w.economy.transactions.len(), 3);
    assert_eq!(w.economy.assets[ITEM].supply, 1.);

    let g = &mut w.characters.get_mut("citizen-3").unwrap().mind_graph;
    let brand = g
        .find_by_schema("it:concept/brand-identity")
        .unwrap()
        .instance_id
        .clone();
    let binding = g
        .outgoing_edges(&brand)
        .into_iter()
        .find(|e| g.nodes[&e.target_instance_id].schema_id == "it:concept/buy-magic-product")
        .unwrap()
        .edge_id
        .clone();
    g.edges.get_mut(&binding).unwrap().polarity = Polarity::Inhibitory;
    act(&mut w, "shutter-ad", "");
    assert_eq!(
        light(&w),
        None,
        "second shutter cancels the new illumination"
    );
    act(&mut w, "open-refill-counter", "");
    wait(&mut w, 35);
    assert_eq!(
        w.economy.transactions.len(),
        3,
        "an identity label without its positive buy binding is not a motive"
    );
    w.characters
        .get_mut("citizen-3")
        .unwrap()
        .mind_graph
        .edges
        .get_mut(&binding)
        .unwrap()
        .polarity = Polarity::Excitatory;
    act(&mut w, "open-refill-counter", "");
    wait(&mut w, 12);
    assert_eq!(w.economy.transactions.len(), 4);
    assert_eq!(w.economy.transactions.last().unwrap().buyer_id, "citizen-3");
    assert_eq!(w.economy.assets[ITEM].supply, 0.);
    assert_eq!(w.economy.holdings["citizen-3"][ITEM], 1.);
    assert!(w.progress.objectives.iter().all(|o| o.completed));
    assert!(intention_tower_game_lib::systems::economy::profit_evidence(
        &w, ITEM, 3, 40.
    ));
    assert!(!intention_tower_game_lib::systems::economy::profit_evidence(&w, ITEM, 3, 41.));
}

#[test]
fn wayside_camp_first_meal_is_free_but_a_witnessed_example_and_new_invite_are_not_optional() {
    use intention_tower_game_lib::models::wayside::Stage;
    const P: &str = "protagonist";
    const H: &str = "vagrant-leader";
    let mut w = load("postmodern-vagrant");
    let run = SimulationRunner::new();
    let wait = |w: &mut WorldState, n| {
        for _ in 0..n {
            run.tick(w, 0.5);
        }
    };
    // No time passes by merely clicking a movement control or crossing a portal.
    let walk = |w: &mut WorldState, x: f64| {
        while (w.characters[P].position.x - x).abs() > 0.01 {
            let dx = x - w.characters[P].position.x;
            intention_tower_game_lib::movement::move_character(w, P, dx.clamp(-40., 40.), 0.)
                .unwrap();
        }
    };
    let hunger = |w: &WorldState| {
        w.characters[P]
            .mind_graph
            .resource_value("it:concept/hunger")
    };
    let evidence = |w: &WorldState, stage| w.wayside.as_ref().unwrap().evidence(w, stage);
    let rejected = |e: Vec<WorldEvent>| {
        e.iter()
            .any(|e| matches!(e, WorldEvent::CommandRejected { .. }))
    };
    let baseline = hunger(&w);
    assert!(rejected(execute_as(&mut w, H, "offer-camp-stew", P)));
    wait(&mut w, 18);
    assert_eq!(hunger(&w), baseline);
    walk(&mut w, 1800.);
    assert!(rejected(execute_as(
        &mut w,
        "friend",
        "trace-poster-source",
        P
    )));
    assert!(w.wayside.as_ref().unwrap().exposure.is_none());
    execute_as(&mut w, H, "offer-camp-stew", P);
    wait(&mut w, 8);
    assert_eq!(w.items["camp-stew"].quantity, 0.);
    assert_eq!(w.economy.assets["camp-stew"].supply, 0.);
    assert!(hunger(&w) < baseline);
    assert!(!evidence(&w, Stage::Meal) && !evidence(&w, Stage::Source));
    assert!(rejected(execute_as(
        &mut w,
        H,
        "offer-spare-patch",
        "vagrant-1"
    )));
    walk(&mut w, 1200.);
    wait(&mut w, 40);
    assert_eq!(hunger(&w), 0.65);
    assert!(evidence(&w, Stage::Meal));
    walk(&mut w, 440.);
    execute_as(&mut w, "friend", "trace-poster-source", P);
    wait(&mut w, 8);
    assert!(evidence(&w, Stage::Source));
    // Help elsewhere can be genuine without this traveler witnessing it.
    execute_as(&mut w, H, "offer-spare-patch", "vagrant-1");
    wait(&mut w, 10);
    let absent = &w
        .wayside
        .as_ref()
        .unwrap()
        .example
        .as_ref()
        .unwrap()
        .observer_ids;
    assert!(!absent.iter().any(|id| id == P));
    assert_ne!(
        w.items["rain-shelter"].abstract_type.as_deref(),
        Some("it:concept/repaired-shelter")
    );
    walk(&mut w, 1815.);
    execute_as(&mut w, H, "invite-at-shelter", P);
    // The helper is already on site. A demonstration presented AFTER the
    // invitation cannot hijack the traveler's pending walk to the seat.
    execute_as(&mut w, H, "offer-spare-patch", "vagrant-1");
    wait(&mut w, 12);
    let seen = w.wayside.as_ref().unwrap().example.as_ref().unwrap();
    assert!(seen.observer_ids.iter().any(|id| id == P));
    assert_eq!(w.characters[P].position.x, 1965.);
    assert!(w.wayside.as_ref().unwrap().repair.is_none());
    // A personal visual can fade. The helper can demonstrate again; neither
    // that motor nor the earlier (already answered) question repairs the roof.
    let old_example = seen.tick;
    wait(&mut w, 42);
    execute_as(&mut w, H, "invite-at-shelter", P);
    wait(&mut w, 5);
    assert_eq!(w.characters[P].position.x, 1965.);
    execute_as(&mut w, H, "offer-spare-patch", "vagrant-1");
    wait(&mut w, 5);
    let fresh = w.wayside.as_ref().unwrap().example.as_ref().unwrap();
    assert!(fresh.tick > old_example && fresh.observer_ids.iter().any(|id| id == P));
    assert!(w.wayside.as_ref().unwrap().repair.is_none());
    execute_as(&mut w, H, "invite-at-shelter", P);
    wait(&mut w, 12);
    assert!(evidence(&w, Stage::Repair));
    assert_eq!(w.characters[P].position.x, 2225.);
    assert_eq!(
        w.items["rain-shelter"].abstract_type.as_deref(),
        Some("it:concept/repaired-shelter")
    );
    assert_eq!(w.items["camp-stew"].quantity, 0.);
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
