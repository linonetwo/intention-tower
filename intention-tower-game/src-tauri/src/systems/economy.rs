use super::System;
use crate::models::{
    commands::CommandEffect,
    economy::EconomyTransaction,
    events::WorldEvent,
    mind_graph::ActionPhysicalOutcome,
    mind_node::{ActionPhysicalEffect, NodeType},
    world_state::WorldState,
};
use std::collections::HashSet;

pub(super) fn holding(state: &WorldState, owner: &str, item: &str) -> f64 {
    state
        .economy
        .holdings
        .get(owner)
        .and_then(|h| h.get(item))
        .copied()
        .unwrap_or_default()
}

/// Each resident can want one unit. Locality and the authored purchase action
/// distinguish a potential customer from an unrelated character with a meme.
fn potential_customer(state: &WorldState, id: &str, item: &str) -> bool {
    let Some(seller) = state
        .economy
        .assets
        .get(item)
        .and_then(|a| a.owner_id.as_deref())
    else {
        return false;
    };
    id != seller
        && state.same_room(id, item)
        && state
            .economy
            .markets
            .get(item)
            .is_some_and(|m| state.same_room(id, &m.factory_id))
        && holding(state, id, item) == 0.0
        && state.characters.get(id).is_some_and(|c| {
            c.mind_graph.nodes.values().any(|n| {
                n.action.as_ref().is_some_and(|a| {
                    !a.innate
                        && matches!(&a.physical_effect,
                Some(ActionPhysicalEffect::PurchaseProduct { item_id }) if item_id == item)
                })
            })
        })
}

fn desire(state: &WorldState, id: &str, item: &str, needs_attention: bool) -> f64 {
    let Some(market) = state.economy.markets.get(item) else {
        return 0.0;
    };
    if market.refill.is_some() {
        return super::refill::motive(state,id,item,needs_attention).map_or(0., |(drive,_,_)| drive);
    }
    if !potential_customer(state, id, item) {
        return 0.0;
    }
    state.characters[id]
        .mind_graph
        .nodes
        .values()
        .filter(|n| {
            n.node_type == NodeType::Meme
                && n.active
                && (!needs_attention || n.attended)
                && n.schema_id == market.desire_schema_id
        })
        .map(|n| n.value * n.effective_strength())
        .fold(0.0, f64::max)
}

pub fn demanders(state: &WorldState, item: &str) -> usize {
    state
        .characters
        .keys()
        .filter(|id| desire(state, id, item, false) > 0.0)
        .count()
}

pub(super) fn audience(state: &WorldState, item: &str) -> Vec<String> {
    let mut ids: Vec<_> = state
        .characters
        .keys()
        .filter(|id| potential_customer(state, id, item) && desire(state, id, item, false) == 0.0)
        .cloned()
        .collect();
    ids.sort();
    ids
}

pub(super) fn purchase_drive(state: &WorldState, buyer: &str, item: &str) -> f64 {
    let Some(asset) = state.economy.assets.get(item) else {
        return 0.0;
    };
    if !state.economy.markets.get(item).is_some_and(|m| m.opened)
        || asset.supply < 1.0
        || !asset
            .owner_id
            .as_deref()
            .is_some_and(|seller| state.same_room(buyer, seller))
        || !state
            .economy
            .accounts
            .get(buyer)
            .is_some_and(|cash| *cash >= asset.unit_price)
    {
        return 0.0;
    }
    desire(state, buyer, item, true)
}

pub(crate) fn market_command_check(
    state: &WorldState,
    actor: &str,
    effect: &CommandEffect,
) -> Result<(), &'static str> {
    let item = match effect {
        CommandEffect::OpenFactory { item_id }
        | CommandEffect::ProduceBatch { item_id }
        | CommandEffect::AdvertiseProduct { item_id, .. } => item_id,
        _ => return Ok(()),
    };
    let market = state.economy.markets.get(item).ok_or("market_not_found")?;
    let asset = state.economy.assets.get(item).ok_or("asset_not_found")?;
    if asset.owner_id.as_deref() != Some(actor)
        || !state.same_room(actor, &market.factory_id)
        || !state.same_room(actor, item)
    {
        return Err("factory_not_accessible");
    }
    let cost = match effect {
        CommandEffect::AdvertiseProduct { .. } => {
            return if audience(state, item).is_empty() {
                Err("no_new_market_audience")
            } else {
                Ok(())
            }
        }
        CommandEffect::OpenFactory { .. } => {
            if market.opened {
                return Err("factory_already_open");
            }
            if demanders(state, item) < market.min_demanders as usize {
                return Err("insufficient_local_demand");
            }
            market.opening_cost
        }
        CommandEffect::ProduceBatch { .. } => {
            if !market.opened {
                return Err("factory_not_open");
            }
            // Never charge for a surplus batch which this finite audience cannot absorb.
            if market.refill.is_some() {
                if asset.supply > 0. { return Err("shelf_still_stocked"); }
            } else {
                let remaining = state.characters.keys().filter(|id| potential_customer(state, id, item)).count();
                if asset.supply + f64::from(market.batch_size) > remaining as f64 {
                    return Err("batch_exceeds_market");
                }
            }
            market.batch_cost
        }
        _ => unreachable!(),
    };
    if !state
        .economy
        .accounts
        .get(actor)
        .is_some_and(|cash| cash.is_finite() && *cash >= cost)
    {
        return Err("insufficient_funds");
    }
    Ok(())
}

pub(super) fn operate(
    state: &mut WorldState,
    actor: &str,
    effect: &CommandEffect,
) -> Result<(), &'static str> {
    market_command_check(state, actor, effect)?;
    let (item, opening) = match effect {
        CommandEffect::OpenFactory { item_id } => (item_id, true),
        CommandEffect::ProduceBatch { item_id } => (item_id, false),
        _ => unreachable!(),
    };
    let market = state.economy.markets.get_mut(item).unwrap();
    let cost = if opening {
        market.opened = true;
        market.opening_cost
    } else {
        market.units_produced += market.batch_size;
        let units = f64::from(market.batch_size);
        state.economy.assets.get_mut(item).unwrap().supply += units;
        state.items.get_mut(item).unwrap().quantity += units;
        *state
            .economy
            .holdings
            .get_mut(actor)
            .unwrap()
            .entry(item.clone())
            .or_default() += units;
        market.batch_cost
    };
    *state.economy.accounts.get_mut(actor).unwrap() -= cost;
    market.costs_incurred += cost;
    Ok(())
}

/// The only transfer of goods and money. Both explicit legacy trades and
/// independent purchase actions enter here after their own authorization.
pub(super) fn settle(
    state: &mut WorldState,
    item: &str,
    buyer: &str,
    seller: &str,
    quantity: f64,
) -> Result<f64, &'static str> {
    let asset = state.economy.assets.get(item).ok_or("asset_not_found")?;
    if buyer == seller {
        return Err("self_trade");
    }
    if !quantity.is_finite() || quantity <= 0.0 {
        return Err("invalid_quantity");
    }
    if asset.owner_id.as_deref() != Some(seller) {
        return Err("seller_does_not_own_asset");
    }
    let price = asset.unit_price * quantity;
    let buyer_cash = state
        .economy
        .accounts
        .get(buyer)
        .ok_or("trade_party_not_found")?;
    let seller_cash = state
        .economy
        .accounts
        .get(seller)
        .ok_or("trade_party_not_found")?;
    if !price.is_finite()
        || price < 0.0
        || !buyer_cash.is_finite()
        || !(seller_cash + price).is_finite()
        || !asset.supply.is_finite()
    {
        return Err("invalid_trade_value");
    }
    if asset.supply < quantity || holding(state, seller, item) < quantity {
        return Err("insufficient_supply");
    }
    if *buyer_cash < price {
        return Err("insufficient_funds");
    }

    let asset = state.economy.assets.get_mut(item).unwrap();
    asset.supply -= quantity;
    if let Some(world_item) = state.items.get_mut(item) {
        world_item.quantity = asset.supply;
    }
    *state.economy.accounts.get_mut(buyer).unwrap() -= price;
    *state.economy.accounts.get_mut(seller).unwrap() += price;
    *state
        .economy
        .holdings
        .entry(buyer.into())
        .or_default()
        .entry(item.into())
        .or_default() += quantity;
    *state
        .economy
        .holdings
        .get_mut(seller)
        .unwrap()
        .get_mut(item)
        .unwrap() -= quantity;
    state.economy.transactions.push(EconomyTransaction {
        tick: state.tick,
        item_id: item.into(),
        seller_id: seller.into(),
        buyer_id: buyer.into(),
        quantity,
        total_price: price,
    });
    // A factory book needs its lifetime receipts to compute net earnings;
    // legacy non-factory levels retain their existing bounded trade history.
    if state.economy.markets.is_empty() && state.economy.transactions.len() > 500 {
        state.economy.transactions.remove(0);
    }
    state.pending_events.push(WorldEvent::AssetTraded {
        item_id: item.into(),
        seller_id: seller.into(),
        buyer_id: buyer.into(),
        quantity,
        total_price: price,
    });
    Ok(price)
}

/// Every customer motor must join its same-person transfer, including returns.
pub(super) fn confirmed_sale<'a>(state: &'a WorldState, item: &str, buyer: &str,
    episode: &crate::models::mind_graph::ActionEpisode) -> Option<&'a EconomyTransaction> {
    let market = state.economy.markets.get(item)?;
    let seller = state.economy.assets.get(item)?.owner_id.as_deref()?;
    let ActionPhysicalOutcome::PurchaseProduct {item_id,seller_id,total_price,desire_schema_id} = episode.physical_outcome.as_ref()? else {return None};
    if !episode.autonomous || item_id != item || seller_id != seller { return None; }
    if let Some(stall) = &market.refill {
        let cue = episode.stimulus.as_ref()?;
        let source = if *desire_schema_id == market.desire_schema_id { &market.desire_schema_id }
            else if *desire_schema_id == stall.brand_schema_id { &stall.opening_schema_id } else { return None };
        if cue.emitter_id.as_deref() != Some(seller) || cue.observation_schema_id != *source
            || !episode.choice_arrival.as_ref().is_some_and(|a| a.item_id == item) {return None;}
    } else if episode.stimulus.is_some() || *desire_schema_id != market.desire_schema_id { return None; }
    state.economy.transactions.iter().find(|t| t.tick == episode.executed_at && t.buyer_id == buyer
        && t.seller_id == seller && t.item_id == item && t.quantity == 1. && t.total_price == *total_price)
}

pub fn profit_evidence(state: &WorldState, item: &str, distinct: u32, minimum: f64) -> bool {
    let Some(market) = state
        .economy
        .markets
        .get(item)
        .filter(|m| m.opened && m.units_produced > 0)
    else {
        return false;
    };
    let mut sales = 0.0;
    let mut buyers = HashSet::new();
    for (id,c) in &state.characters {
        for trade in c.mind_graph.action_episodes.iter().filter_map(|e| confirmed_sale(state,item,id,e)) {
            buyers.insert(id);
            sales += trade.total_price;
        }
    }
    distinct > 0
        && minimum > 0.0
        && buyers.len() >= distinct as usize
        && sales - market.costs_incurred >= minimum
}

/// A read-only demand projection: advancing time never creates goods or sales.
pub struct EconomySystem;
impl System for EconomySystem {
    fn name(&self) -> &'static str {
        "EconomySystem"
    }
    fn run(&self, state: &mut WorldState, _dt: f64) {
        let demand: Vec<_> = state
            .economy
            .assets
            .keys()
            .map(|id| {
                let count = if state.economy.markets.contains_key(id) {
                    demanders(state, id) as f64
                } else {
                    state
                        .characters
                        .values()
                        .flat_map(|c| c.mind_graph.nodes.values())
                        .filter(|n| {
                            n.node_type == NodeType::Meme
                                && n.active
                                && n.schema_id.contains("desire")
                                && n.schema_id.contains(id)
                        })
                        .map(|n| n.value * n.effective_strength())
                        .sum::<f64>()
                        .max(0.0)
                };
                (id.clone(), count)
            })
            .collect();
        for (item, count) in demand {
            state.economy.assets.get_mut(&item).unwrap().demand = count;
        }
    }
}
