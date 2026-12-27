use intention_tower_game_lib::command_rules::{command_available, normalized_target_id};
use intention_tower_game_lib::level_loader::load_level_from_path;
use intention_tower_game_lib::models::commands::{CommandDef, Precondition, TargetingMode};
use serde_json::{json, Value};
use std::path::PathBuf;

#[cfg(feature = "test-server")]
mod dispatch_contract {
    use super::*;
    use intention_tower_game_lib::models::commands::CommandEffect;
    use intention_tower_game_lib::models::events::WorldEvent;
    use intention_tower_game_lib::models::mind_node::Modality;
    use intention_tower_game_lib::test_server::{dispatch::call_tool, state::TestServerState};

    fn state(paused: bool, effects: Vec<CommandEffect>) -> TestServerState {
        let state = TestServerState::new();
        let mut world = load_level_from_path(&levels().join("smart-cat")).unwrap();
        world.paused = paused;
        world.progress.objectives.clear();
        world.progress.failure_rules.clear();
        world.command_defs.push(CommandDef {
            command_id: "dispatch-contract".into(),
            label: "test".into(),
            hotkey: None,
            item_id: None,
            targeting: TargetingMode::NoTarget,
            preconditions: vec![],
            effect_templates: effects,
        });
        *state.world.lock().unwrap() = world;
        state
    }

    fn args() -> Value {
        // NoTarget must ignore this nonexistent supplied target in response matching too.
        json!({"command_id": "dispatch-contract", "actor_id": "trainer", "target_id": "not-a-character"})
    }

    fn observation() -> CommandEffect {
        CommandEffect::SpawnObservation {
            schema_id: "test:dispatch-cue".into(),
            modality: Modality::Auditory,
            about: "test".into(),
            signal_type: None,
            group_context: None,
            action_credit: None,
            social_reward_scale: 1.0,
            ttl: 12,
            strength: 1.0,
            target_character_id: None,
        }
    }

    #[tokio::test]
    async fn immediate_dispatch_reports_domain_rejections_and_does_not_count_them() {
        for scenario in ["collision", "noop", "insufficient_resource"] {
            let state = state(false, vec![]);
            let expected_reason;
            {
                let mut world = state.world.lock().unwrap();
                let effects = match scenario {
                    "collision" => {
                        let position = world.characters["trainer"].position.clone();
                        let target = world.characters.get_mut("cat-billi").unwrap();
                        target.position.x = position.x + 10.0;
                        target.position.y = position.y;
                        expected_reason = "movement_rejected";
                        vec![CommandEffect::MoveCharacter {
                            delta_x: 10.0,
                            delta_y: 0.0,
                            target_character_id: None,
                        }]
                    }
                    "insufficient_resource" => {
                        let resource = world
                            .characters
                            .get_mut("trainer")
                            .unwrap()
                            .mind_graph
                            .nodes
                            .values_mut()
                            .find(|node| node.is_resource())
                            .unwrap();
                        resource.value = 0.0;
                        let schema = resource.schema_id.clone();
                        expected_reason = "insufficient_resource";
                        vec![
                            observation(),
                            CommandEffect::ConsumeResource {
                                resource_schema_id: schema,
                                amount: 0.5,
                                target_character_id: None,
                            },
                        ]
                    }
                    _ => {
                        expected_reason = "no_effect_applied";
                        vec![CommandEffect::DeleteNode {
                            schema_id: "test:absent".into(),
                            target_character_id: None,
                        }]
                    }
                };
                world.command_defs.last_mut().unwrap().effect_templates = effects;
                // An older matching success cannot override this invocation's later rejection.
                world.pending_events.push(WorldEvent::CommandExecuted {
                    command_id: "dispatch-contract".into(),
                    actor_id: "trainer".into(),
                    target_id: None,
                });
            }
            let response = call_tool(&state, "execute_command", &args()).await.unwrap();
            assert_eq!(response["success"], false, "{}", scenario);
            assert_eq!(response["queued"], false);
            assert_eq!(response["executed"], false);
            let events: Vec<WorldEvent> =
                serde_json::from_value(response["events"].clone()).unwrap();
            assert!(events.iter().any(|event| matches!(event, WorldEvent::CommandRejected { command_id, actor_id, target_id, reason } if command_id == "dispatch-contract" && actor_id == "trainer" && target_id.is_none() && reason == expected_reason)));
            let world = state.world.lock().unwrap();
            assert!(!world
                .progress
                .command_counts
                .contains_key("dispatch-contract"));
            assert!(!world
                .progress
                .command_targets
                .contains_key("dispatch-contract"));
        }
    }

    #[tokio::test]
    async fn tool_queue_keeps_each_item_and_target_across_hand_changes() {
        let state = TestServerState::new();
        let mut world = load_level_from_path(&levels().join("pavlov")).unwrap();
        world.paused = true;
        *state.world.lock().unwrap() = world;
        for (item, command, dog) in [
            ("fast-metronome", "ring-bell", "dog"),
            ("meat", "feed", "control-dog"),
        ] {
            let tool = json!({"actor_id": "pavlov", "item_id": item});
            let cmd = json!({"actor_id": "pavlov", "target_id": dog, "command_id": command});
            let taken = call_tool(&state, "take_item", &tool).await.unwrap();
            assert_eq!(taken["items"][item]["owner_id"], "pavlov");
            assert!(call_tool(&state, "execute_command", &cmd).await.is_err());
            let equipped = call_tool(&state, "equip_item", &tool).await.unwrap();
            assert_eq!(equipped["left_hand"]["pavlov"], item);
            let queued = call_tool(&state, "execute_command", &cmd).await.unwrap();
            assert_eq!(queued["queued"], true);
        }
        let empty = json!({"actor_id": "pavlov", "item_id": null});
        let snapshot = call_tool(&state, "equip_item", &empty).await.unwrap();
        assert_eq!(snapshot["tick"], 0);
        assert_eq!(snapshot["left_hand"], json!({}));
        assert_eq!(snapshot["pending_commands"].as_array().unwrap().len(), 2);
        call_tool(&state, "step_tick", &json!({})).await.unwrap();
        let world = state.world.lock().unwrap();
        for id in ["dog", "control-dog"] {
            let graph = &world.characters[id].mind_graph;
            assert_eq!(graph.nodes.contains_key("obs_it_concept_hear-metronome"), id == "dog");
            assert_eq!(graph.nodes["obs_it_concept_see-food"].active, id == "control-dog");
        }
    }

    #[tokio::test]
    async fn accepted_queue_is_not_reported_as_executed() {
        let state = state(true, vec![observation()]);
        let response = call_tool(&state, "execute_command", &args()).await.unwrap();
        assert_eq!(response["success"], true);
        assert_eq!(response["queued"], true);
        assert_eq!(response["executed"], false);
        assert_eq!(response["events"], json!([]));
        let world = state.world.lock().unwrap();
        assert_eq!(world.pending_commands.len(), 1);
        assert_eq!(world.pending_commands[0].target_id, None);
        assert!(!world
            .progress
            .command_counts
            .contains_key("dispatch-contract"));
    }

    #[tokio::test]
    async fn immediate_success_uses_last_matching_normalized_outcome() {
        let state = state(false, vec![observation()]);
        state
            .world
            .lock()
            .unwrap()
            .pending_events
            .push(WorldEvent::CommandRejected {
                command_id: "dispatch-contract".into(),
                actor_id: "trainer".into(),
                target_id: None,
                reason: "older-outcome".into(),
            });
        let response = call_tool(&state, "execute_command", &args()).await.unwrap();
        assert_eq!(response["success"], true);
        assert_eq!(response["queued"], false);
        assert_eq!(response["executed"], true);
        assert_eq!(
            state.world.lock().unwrap().progress.command_counts["dispatch-contract"],
            1
        );
    }
}

fn levels() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../assets/levels")
}

#[test]
fn all_twenty_one_bundled_levels_load() {
    let mut count = 0;
    for entry in std::fs::read_dir(levels()).unwrap() {
        let path = entry.unwrap().path();
        if path.join("level.jsonld").exists() {
            load_level_from_path(&path)
                .unwrap_or_else(|error| panic!("{}: {}", path.display(), error));
            count += 1;
        }
    }
    assert_eq!(count, 21);
}

#[test]
fn declared_roles_reject_other_actors_targets_and_self_targeting() {
    let world = load_level_from_path(&levels().join("pavlov")).unwrap();
    let mut command = world.command_defs[0].clone();
    command.item_id = None;
    command.preconditions = vec![
        Precondition::ActorIs {
            character_ids: vec!["pavlov".into()],
        },
        Precondition::TargetIs {
            character_ids: vec!["dog".into()],
        },
        Precondition::TargetIsNotActor,
    ];
    assert!(command_available(&command, "pavlov", Some("dog"), &world));
    assert!(!command_available(&command, "dog", Some("pavlov"), &world));
    assert!(!command_available(
        &command,
        "pavlov",
        Some("pavlov"),
        &world
    ));
    command.preconditions = vec![Precondition::TargetIsNotActor];
    assert!(!command_available(&command, "dog", Some("dog"), &world));
}

#[test]
fn authored_roles_are_loaded_and_enforced_by_the_shared_api_rules() {
    for (level, actor, targets) in [
        ("pavlov", "pavlov", vec!["dog", "control-dog"]),
        ("smart-cat", "trainer", vec!["cat-billi"]),
        ("gosling", "lorenz", vec!["gosling"]),
        (
            "the-wave",
            "teacher-wenger",
            vec!["tim", "student-a", "student-b"],
        ),
    ] {
        let mut world = load_level_from_path(&levels().join(level)).unwrap();
        if level == "pavlov" {
            for item in ["fast-metronome", "slow-metronome", "meat"] {
                intention_tower_game_lib::command_rules::take_item(&mut world, actor, item).unwrap();
            }
            intention_tower_game_lib::command_rules::equip_item(&mut world, actor, Some("fast-metronome")).unwrap();
        }
        assert_eq!(world.default_actor_id.as_deref(), Some(actor));
        let default_target = world.default_target_id.clone().unwrap();
        assert!(targets.contains(&default_target.as_str()));
        assert!(
            world.command_defs.iter().any(|command| command_available(
                command,
                actor,
                Some(&default_target),
                &world
            )),
            "{} default pair needs an available starting command, not a particular list order",
            level
        );
        for target in &targets {
            assert!(
                world.characters.contains_key(*target),
                "{} local target ID {}",
                level,
                target
            );
        }
        // A real, existing character outside the authored cohort must not qualify.
        let mut outsider = world.characters[actor].clone();
        outsider.id = "outside-cohort".into();
        world.characters.insert(outsider.id.clone(), outsider);
        for command in &world.command_defs.clone() {
            if let Some(item) = command.item_id.as_deref() {
                intention_tower_game_lib::command_rules::equip_item(&mut world, actor, Some(item)).unwrap();
            }
            if level == "pavlov" && command.command_id == "probe-both" {
                assert_eq!(command.targeting, TargetingMode::NoTarget);
                assert!(command_available(command, actor, None, &world));
                assert!(!command_available(command, "outside-cohort", None, &world));
                continue;
            }
            if level == "the-wave" && command.command_id == "dismiss-wave" {
                assert!(matches!(command.targeting, TargetingMode::NoTarget));
                assert!(!command_available(command, actor, None, &world));
                assert!(command.preconditions.iter().any(|p| matches!(p,
                    Precondition::ActorIs { character_ids } if character_ids == &vec![actor.to_owned()])));
                continue;
            }
            if level == "the-wave" && command.command_id == "voice-dissent" {
                assert!(matches!(command.targeting, TargetingMode::NoTarget));
                assert!(command_available(command, "outsider", None, &world));
                assert!(!command_available(command, actor, None, &world));
                assert!(!command_available(command, "outside-cohort", None, &world));
                continue;
            }
            assert!(command.preconditions.iter().any(|pre| matches!(pre, Precondition::ActorIs { character_ids } if character_ids == &vec![actor.to_owned()])));
            assert!(command.preconditions.iter().any(|pre| matches!(pre, Precondition::TargetIs { character_ids } if character_ids == &targets.iter().map(|id| (*id).to_owned()).collect::<Vec<_>>())));
            // Existing scenario-specific predicates still gate the correct pair
            // (e.g. smart-cat reward requires an executed motor response).
            let mut ungated_roles = command.clone();
            ungated_roles.preconditions.retain(|pre| {
                !matches!(
                    pre,
                    Precondition::ActorIs { .. }
                        | Precondition::TargetIs { .. }
                        | Precondition::TargetIsNotActor
                )
            });
            for target in &targets {
                assert_eq!(
                    command_available(command, actor, Some(target), &world),
                    command_available(&ungated_roles, actor, Some(target), &world)
                );
                assert!(!command_available(command, target, Some(target), &world));
                assert!(!command_available(
                    command,
                    "outside-cohort",
                    Some(target),
                    &world
                ));
            }
            assert!(!command_available(command, actor, Some(actor), &world));
            assert!(!command_available(
                command,
                actor,
                Some("outside-cohort"),
                &world
            ));
        }
    }
}

#[test]
fn no_target_checks_the_actor_and_ignores_supplied_target() {
    let world = load_level_from_path(&levels().join("pavlov")).unwrap();
    let command = CommandDef {
        item_id: None,
        targeting: TargetingMode::NoTarget,
        preconditions: vec![Precondition::TargetIs {
            character_ids: vec!["pavlov".into()],
        }],
        ..world.command_defs[0].clone()
    };
    for target in [None, Some("dog"), Some("does-not-exist")] {
        assert!(command_available(&command, "pavlov", target, &world));
        assert_eq!(normalized_target_id(command.targeting, target), None);
        assert!(!command_available(&command, "dog", target, &world));
    }
}

fn invalid_command_error(command: Value) -> String {
    static NEXT: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let path = std::env::temp_dir().join(format!(
        "intention-command-validation-{}-{}",
        std::process::id(),
        NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed)
    ));
    std::fs::create_dir(&path).unwrap();
    for entry in std::fs::read_dir(levels().join("pavlov")).unwrap() {
        let entry = entry.unwrap();
        std::fs::copy(entry.path(), path.join(entry.file_name())).unwrap();
    }
    let commands = if command.is_array() {
        command
    } else {
        json!([command])
    };
    std::fs::write(
        path.join("commands.jsonld"),
        serde_json::to_vec(&json!({ "commands": commands })).unwrap(),
    )
    .unwrap();
    let error = load_level_from_path(&path).unwrap_err().to_string();
    std::fs::remove_dir_all(&path).unwrap();
    error
}

#[test]
fn malformed_declarations_fail_closed_with_command_context() {
    let base = json!({"commandId": "unsafe-command", "targeting": "NoTarget", "preconditions": [], "effects": [{"type": "ModifyNodeValue", "schemaId": "it:concept/hunger", "delta": 0.1}]});
    let bad_conditions = [
        json!({"type": "ActorIs", "characterIds": []}),
        json!({"type": "TargetIs"}),
        json!({"type": "TargetIsNotActorr"}),
        json!({"type": "TargetHasNode"}),
        json!({"type": "TargetNodeValue", "schemaId": "it:concept/hunger", "op": "GTEE", "threshold": 1}),
        json!({"type": "ActorResource", "resourceSchemaId": "energy", "op": "GTE"}),
        json!({"type": "IsVirtualContext"}),
        json!({"schemaId": "it:concept/hunger"}),
    ];
    for condition in bad_conditions {
        let mut command = base.clone();
        command["preconditions"] = json!([condition]);
        assert!(invalid_command_error(command).contains("unsafe-command"));
    }
    for effect in [
        json!({"type": "ModifyNodeValue", "schemaId": "it:concept/hunger"}),
        json!({"type": "ModifyNodeValu", "delta": 1}),
        json!({"delta": 1}),
    ] {
        let mut command = base.clone();
        command["effects"] = json!([effect]);
        assert!(invalid_command_error(command).contains("unsafe-command"));
    }
    let mut command = base.clone();
    command["targeting"] = json!("NoTargte");
    assert!(invalid_command_error(command).contains("unsafe-command"));
    assert!(invalid_command_error(json!([base.clone(), base.clone()])).contains("duplicate"));
    let mut command = base.clone();
    command.as_object_mut().unwrap().remove("effects");
    assert!(invalid_command_error(command).contains("unsafe-command"));
    let mut command = base;
    command["effects"] = json!([]);
    assert!(invalid_command_error(command).contains("unsafe-command"));
}

#[test]
fn invalid_social_signal_metadata_fails_closed_with_command_context() {
    let base = json!({
        "commandId": "social-metadata", "targeting": "RequiresTarget", "preconditions": [],
        "effects": [{"type": "SpawnObservation", "schemaId": "test:arbitrary-cue",
            "modality": "Social", "about": "test:speaker", "ttl": 12, "strength": 0.8,
            "signalType": "Approval", "groupContext": "authored-group"}]
    });
    for invalid_type in [json!("Approvaal"), json!("approval"), json!(42)] {
        let mut command = base.clone();
        command["effects"][0]["signalType"] = invalid_type;
        let error = invalid_command_error(command);
        assert!(error.contains("social-metadata"), "{error}");
    }
    let mut command = base;
    command["effects"][0]["groupContext"] = json!(["not-a-string"]);
    assert!(invalid_command_error(command).contains("social-metadata"));
}

#[test]
fn invalid_action_credit_metadata_fails_closed_with_command_context() {
    let valid = json!({
        "actions": [{"actionSchemaId":"test:sit", "stimulusSchemaId":"test:instruction", "posture":"sitting"}],
        "emitterId":"teacher", "groupContext":"group", "maxAgeTicks":10
    });
    let base = json!({
        "commandId":"credit-metadata", "targeting":"RequiresTarget", "preconditions":[],
        "effects":[{"type":"SpawnObservation", "schemaId":"test:approval", "modality":"Social",
            "about":"test:teacher", "ttl":12, "strength":0.8, "signalType":"Approval", "groupContext":"group",
            "actionCredit":valid}]
    });
    for (field, value) in [
        ("maxAgeTicks", json!(0)),
        ("maxAgeTicks", json!(1001)),
        ("maxAgeTicks", json!(1.5)),
        ("maxAgeTicks", json!(-1)),
        ("emitterId", json!("")),
        ("groupContext", json!("")),
        ("actions", json!([])),
        (
            "actions",
            json!([{"actionSchemaId":"test:sit", "stimulusSchemaId":"test:instruction", "posture":"flying"}]),
        ),
        (
            "actions",
            json!([{"actionSchemaId":"", "stimulusSchemaId":"test:instruction", "posture":"sitting"}]),
        ),
        (
            "actions",
            json!([{"actionSchemaId":"test:sit", "stimulusSchemaId":"", "posture":"sitting"}]),
        ),
    ] {
        let mut command = base.clone();
        command["effects"][0]["actionCredit"][field] = value;
        let error = invalid_command_error(command);
        assert!(error.contains("credit-metadata"), "{error}");
    }
    for field in ["actions", "emitterId", "groupContext", "maxAgeTicks"] {
        let mut command = base.clone();
        command["effects"][0]["actionCredit"]
            .as_object_mut()
            .unwrap()
            .remove(field);
        assert!(invalid_command_error(command).contains("credit-metadata"));
    }
    let mut command = base;
    command["effects"][0]["actionCredit"]["unknownOption"] = json!(true);
    assert!(invalid_command_error(command).contains("credit-metadata"));
}

#[test]
fn authored_social_metadata_and_need_bindings_reach_command_templates() {
    use intention_tower_game_lib::models::commands::CommandEffect;
    use intention_tower_game_lib::models::mind_node::SignalType;

    let wave = load_level_from_path(&levels().join("the-wave")).unwrap();
    let command = wave
        .command_defs
        .iter()
        .find(|command| command.command_id == "give-approval")
        .unwrap();
    assert!(matches!(&command.effect_templates[0],
        CommandEffect::SpawnObservation { signal_type: Some(SignalType::Approval), group_context: Some(group), .. }
            if group == "the-wave"));
    assert!(!wave
        .command_defs
        .iter()
        .any(|d| d.command_id == "reject-outsider"));
    let dissent = wave
        .command_defs
        .iter()
        .find(|d| d.command_id == "voice-dissent")
        .unwrap();
    assert!(dissent.effect_templates.iter().all(|effect| matches!(effect,
        CommandEffect::SpawnObservation { schema_id, signal_type: None, group_context: Some(group), .. }
        if schema_id == "it:concept/group-dissent" && group == "the-wave")));
    let uniform = wave
        .command_defs
        .iter()
        .find(|command| command.command_id == "introduce-uniform")
        .unwrap();
    let CommandEffect::InjectMeme { meme, .. } = &uniform.effect_templates[0] else {
        panic!("uniform must inject an identity meme");
    };
    assert_eq!(meme.social_need_bindings.len(), 2);
    assert_eq!(
        meme.social_need_bindings[0].need_schema_id,
        "it:concept/loneliness"
    );
    assert_eq!(meme.social_need_bindings[0].relief, 0.2);
    assert_eq!(
        meme.social_need_bindings[1].need_schema_id,
        "it:concept/value-deficit"
    );
    assert_eq!(meme.social_need_bindings[1].relief, 0.2);
    let approval = wave
        .command_defs
        .iter()
        .find(|command| command.command_id == "give-approval")
        .unwrap();
    let CommandEffect::SpawnObservation {
        action_credit: Some(credit),
        ..
    } = &approval.effect_templates[0]
    else {
        panic!("Wave approval must be action-contingent");
    };
    assert_eq!(credit.emitter_id, "teacher-wenger");
    assert_eq!(credit.group_context, "the-wave");
    assert_eq!(credit.max_age_ticks, 10);
    assert_eq!(credit.actions.len(), 2);
    assert_eq!(
        credit.actions[0].action_schema_id,
        "it:concept/sit-on-command"
    );
    assert_eq!(
        credit.actions[0].stimulus_schema_id,
        "it:concept/instruction-sit"
    );
    assert_eq!(
        credit.actions[1].action_schema_id,
        "it:concept/stand-on-command"
    );
    assert_eq!(
        credit.actions[1].stimulus_schema_id,
        "it:concept/instruction-stand"
    );

    let court = load_level_from_path(&levels().join("face-saving")).unwrap();
    let honour = court.command_defs.iter().find(|c| c.command_id == "offer-place-of-honour").unwrap();
    assert!(matches!(honour.effect_templates.as_slice(),
        [CommandEffect::SpawnObservation { schema_id, signal_type: None, action_credit: None, .. }]
            if schema_id == "it:concept/public-honour"),
        "the offer supplies context for a later choice, not an immediate reward or resource debit");
    let pavlov = load_level_from_path(&levels().join("pavlov")).unwrap();
    let bell = pavlov
        .command_defs
        .iter()
        .find(|command| command.command_id == "ring-bell")
        .unwrap();
    assert!(matches!(
        &bell.effect_templates[0],
        CommandEffect::SpawnObservation {
            signal_type: None,
            group_context: None,
            action_credit: None,
            social_reward_scale: 1.0,
            ..
        }
    ));
}

#[test]
fn legacy_observation_effect_dtos_default_social_fields_without_name_inference() {
    use intention_tower_game_lib::models::commands::CommandEffect;
    let effect: CommandEffect = serde_json::from_value(json!({ "SpawnObservation": {
        "schema_id": "test:social-approval-status", "modality": "Social", "about": "test:speaker",
        "ttl": 12, "strength": 0.8, "target_character_id": null
    }}))
    .unwrap();
    assert!(matches!(
        effect,
        CommandEffect::SpawnObservation {
            signal_type: None,
            group_context: None,
            action_credit: None,
            social_reward_scale: 1.0,
            ..
        }
    ));
}
