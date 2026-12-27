use super::*;
use crate::models::events::WorldEvent;
use crate::models::world_state::WorldState;

/// Stateless runner. Each phase sees all writes from the preceding phases.
#[non_exhaustive]
pub struct SimulationRunner;

impl SimulationRunner {
    pub fn new() -> Self {
        Self
    }

    /// Run a single simulation tick. Returns the events generated during this tick.
    pub fn tick(&self, state: &mut WorldState, dt: f64) -> Vec<WorldEvent> {
        if state.paused {
            return Vec::new();
        }

        // Clock, body and incoming commands.
        state.tick += 1;
        crate::room_memory::tick(state);
        time_system::TimeSystem.run(state, dt);
        resource_regen::ResourceRegenSystem.run(state, dt);
        body_state::BodyStateSystem.run(state, dt);
        command_system::CommandSystem.run(state, dt);

        // Perception and learning: allocate attention before conditioning.
        environment_event::EnvironmentEventSystem.run(state, dt);
        perception::PerceptionSystem.run(state, dt);
        follow_target::ImprintingDriveSystem.run(state, dt);
        novelty_habituation::NoveltyHabituationSystem.run(state, dt);
        attention_allocation::AttentionAllocationSystem.run(state, dt);
        classical_conditioning::ClassicalConditioningSystem.run(state, dt);
        instinct_update::InstinctUpdateSystem.run(state, dt);
        threshold::ThresholdSystem.run(state, dt);
        multi_layer_propagation::MultiLayerPropagationSystem.run(state, dt);
        imprinting::ImprintingSystem.run(state, dt);

        // Social propagation and belief conflicts.
        meme_infection::MemeInfectionSystem.run(state, dt);
        meme_emergence::MemeEmergenceSystem.run(state, dt);
        social_signal::SocialSignalSystem.run(state, dt);
        social_dynamics::SocialDynamicsSystem.run(state, dt);
        belief_conflict::BeliefConflictSystem.run(state, dt);
        attention_flood::AttentionFloodSystem.run(state, dt);

        // Decisions and execution: assign credit after the selected action.
        action_selection::ActionSelectionSystem.run(state, dt);
        action_execution::ActionExecutionSystem.run(state, dt);
        follow_target::FollowTargetSystem.run(state, dt);
        operant_conditioning::OperantConditioningSystem.run(state, dt);

        // Settlement: project demand after purchases and evaluate outcomes last.
        mood_cascade::MoodCascadeSystem.run(state, dt);
        cleanup::CleanupSystem.run(state, dt);
        economy::EconomySystem.run(state, dt);
        event_emission::EventEmissionSystem.run(state, dt);
        level_progress::LevelProgressSystem.run(state, dt);

        state
            .pending_events
            .push(WorldEvent::TickCompleted { tick: state.tick });

        state.flush_events()
    }
}

impl Default for SimulationRunner {
    fn default() -> Self {
        Self::new()
    }
}
